import {
  BadRequestException,
  ConflictException,
  Dependencies,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../database/prisma.service';
import { normalizeEmail } from '../contacts/contacts.schemas';
import { SuppressionService } from '../campaigns/suppression.service';
import { EmailVerificationPolicyService } from '../email-verifier/email-verification-policy.service';
import { EmailVerifierService } from '../email-verifier/email-verifier.service';
import { escapeCsvCell } from '../imports/spreadsheet-parser.util';
import { emitAutomationTrigger } from '../automations/automation-events.bus';
import { recordOutboxWebhookEvent } from '../developer/webhook-outbox.util';
import { RedisRateLimiterService } from '../../common/rate-limit/redis-rate-limiter.service';
import { DoubleOptInService } from './double-opt-in.service';
import { EntitlementService } from '../billing/entitlement.service';
import { USAGE_METRICS } from '../billing/billing.constants';
import {
  CONTACT_ATTRIBUTE_MAPPINGS,
  DEFAULT_CONSENT_CONFIG,
  DEFAULT_STYLE_CONFIG,
  FORM_FIELD_TYPES,
  HONEYPOT_FIELD_NAME,
} from './forms.constants';
import {
  validateFormConfiguration,
} from './forms.schemas';
import {
  buildSafeEmbedSnippet,
  buildSubmissionIdempotencyKey,
  createPublicRateLimiter,
  hashRequesterIdentifier,
  isHoneypotTriggered,
  sanitizePlainText,
} from './forms-security.util';

const FORM_SUMMARY_SELECT = Object.freeze({
  id: true,
  organizationId: true,
  name: true,
  publicSlug: true,
  status: true,
  version: true,
  heading: true,
  description: true,
  submitButtonLabel: true,
  successMessage: true,
  redirectUrl: true,
  fieldsConfig: true,
  consentConfig: true,
  styleConfig: true,
  doubleOptInEnabled: true,
  targetListId: true,
  tagIds: true,
  includeCatchAll: true,
  publishedAt: true,
  pausedAt: true,
  archivedAt: true,
  createdAt: true,
  updatedAt: true,
  targetList: { select: { id: true, name: true } },
  _count: { select: { submissions: true } },
});

const EMAIL_SIMPLE_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

@Injectable()
@Dependencies(
  PrismaService,
  ConfigService,
  SuppressionService,
  EmailVerificationPolicyService,
  EmailVerifierService,
  RedisRateLimiterService,
  DoubleOptInService,
  EntitlementService,
)
export class FormsService {
  constructor(
    prismaService,
    configService,
    suppressionService,
    verificationPolicyService,
    emailVerifierService,
    redisRateLimiterService,
    doubleOptInService,
    entitlementService = null,
  ) {
    this.prisma = prismaService;
    this.configService = configService;
    this.suppression = suppressionService;
    this.verificationPolicy = verificationPolicyService;
    this.emailVerifier = emailVerifierService;
    this.rateLimiter = redisRateLimiterService;
    this.doubleOptIn = doubleOptInService;
    this.entitlements = entitlementService;
    this.logger = new Logger(FormsService.name);
  }

  _withEmbedInfo(form) {
    if (!form) return form;
    const frontendUrl = this.configService.get('frontendUrl') || 'http://localhost:3000';
    const maxWidth = form.styleConfig?.maxWidth || 560;
    const embed = buildSafeEmbedSnippet({
      frontendUrl,
      publicSlug: form.publicSlug,
      maxWidth,
    });
    return {
      ...form,
      submissionCount: form._count?.submissions ?? form.submissionCount ?? 0,
      _count: undefined,
      hostedUrl: embed.hostedUrl,
      embedHtml: embed.iframeHtml,
    };
  }

  async getMetadata(organizationId) {
    const [lists, tags, customFields] = await Promise.all([
      this.prisma.contactList.findMany({
        where: { organizationId, deletedAt: null },
        select: { id: true, name: true },
        orderBy: [{ name: 'asc' }],
      }),
      this.prisma.tag.findMany({
        where: { organizationId },
        select: { id: true, name: true, color: true },
        orderBy: [{ name: 'asc' }],
      }),
      this.prisma.customFieldDefinition.findMany({
        where: { organizationId },
        select: { id: true, name: true, key: true, fieldType: true, options: true },
        orderBy: [{ name: 'asc' }],
      }),
    ]);

    return {
      fieldTypes: FORM_FIELD_TYPES,
      contactAttributes: CONTACT_ATTRIBUTE_MAPPINGS,
      resources: { lists, tags, customFields },
    };
  }

  async _verifyOrgMappings(organizationId, { targetListId, tagIds, fieldsConfig }) {
    const errors = [];

    if (targetListId) {
      const list = await this.prisma.contactList.findFirst({
        where: { id: targetListId, organizationId, deletedAt: null },
        select: { id: true },
      });
      if (!list) {
        errors.push({ code: 'INVALID_TARGET_LIST', message: 'Target contact list was not found in this organization.' });
      }
    }

    const uniqueTags = Array.isArray(tagIds) ? Array.from(new Set(tagIds)) : [];
    if (uniqueTags.length > 0) {
      const foundTags = await this.prisma.tag.findMany({
        where: { organizationId, id: { in: uniqueTags } },
        select: { id: true },
      });
      if (foundTags.length !== uniqueTags.length) {
        errors.push({ code: 'INVALID_TAG', message: 'One or more selected tags were not found in this organization.' });
      }
    }

    const customKeys = Array.from(
      new Set(
        (Array.isArray(fieldsConfig) ? fieldsConfig : [])
          .filter((f) => f.mappingTarget === 'custom' && f.mappingKey)
          .map((f) => f.mappingKey),
      ),
    );
    if (customKeys.length > 0) {
      const defs = await this.prisma.customFieldDefinition.findMany({
        where: { organizationId, key: { in: customKeys } },
        select: { key: true },
      });
      const foundSet = new Set(defs.map((d) => d.key));
      for (const k of customKeys) {
        if (!foundSet.has(k)) {
          errors.push({
            code: 'INVALID_CUSTOM_FIELD',
            message: `Custom field "${k}" does not exist in this organization.`,
          });
        }
      }
    }

    return errors;
  }

  async listForms(organizationId, query = {}) {
    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const where = { organizationId, deletedAt: null };
    if (query.status) where.status = query.status;
    if (query.search) {
      const term = query.search.trim();
      where.OR = [
        { name: { contains: term } },
        { publicSlug: { contains: term } },
      ];
    }

    const [rows, total] = await Promise.all([
      this.prisma.signupForm.findMany({
        where,
        select: FORM_SUMMARY_SELECT,
        orderBy: [{ updatedAt: 'desc' }],
        skip,
        take: limit,
      }),
      this.prisma.signupForm.count({ where }),
    ]);

    return {
      items: rows.map((r) => this._withEmbedInfo(r)),
      pagination: {
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  async createForm(organizationId, userId, dto) {
    const mappingErrors = await this._verifyOrgMappings(organizationId, dto);
    if (mappingErrors.length > 0) {
      throw new BadRequestException({
        code: 'INVALID_FORM_MAPPING',
        message: mappingErrors[0].message,
        errors: mappingErrors,
      });
    }

    try {
      const doCreate = async (tx) => {
        if (this.entitlements) {
          await this.entitlements.assertWithinLimit(organizationId, USAGE_METRICS.FORMS, {
            increment: 1,
            db: tx,
          });
        }
        return tx.signupForm.create({
        data: {
          organizationId,
          createdByUserId: userId || null,
          updatedByUserId: userId || null,
          name: dto.name,
          publicSlug: dto.publicSlug,
          status: 'DRAFT',
          version: 1,
          heading: dto.heading ?? dto.name,
          description: dto.description ?? null,
          submitButtonLabel: dto.submitButtonLabel || 'Subscribe',
          successMessage: dto.successMessage || 'Thank you for subscribing!',
          redirectUrl: dto.redirectUrl ?? null,
          fieldsConfig: dto.fieldsConfig,
          consentConfig: dto.consentConfig ?? DEFAULT_CONSENT_CONFIG,
          styleConfig: dto.styleConfig ?? DEFAULT_STYLE_CONFIG,
          doubleOptInEnabled: Boolean(dto.doubleOptInEnabled),
          targetListId: dto.targetListId ?? null,
          tagIds: Array.from(new Set(dto.tagIds || [])),
          includeCatchAll: dto.includeCatchAll !== false,
        },
        select: FORM_SUMMARY_SELECT,
      });
      };
      const created = this.entitlements
        ? await this.entitlements.runWithOrgLock(organizationId, doCreate)
        : await doCreate(this.prisma);
      return this._withEmbedInfo(created);
    } catch (err) {
      if (err?.code === 'P2002') {
        throw new ConflictException('A form with this public slug already exists. Choose a unique slug.');
      }
      throw err;
    }
  }

  async getFormById(organizationId, formId) {
    const form = await this.prisma.signupForm.findFirst({
      where: { id: formId, organizationId, deletedAt: null },
      select: FORM_SUMMARY_SELECT,
    });
    if (!form) {
      throw new NotFoundException('Signup form not found.');
    }
    const summary = await this.getSubmissionsSummary(organizationId, form.id);
    return {
      ...this._withEmbedInfo(form),
      metrics: summary,
    };
  }

  async updateForm(organizationId, userId, formId, dto) {
    const existing = await this.prisma.signupForm.findFirst({
      where: { id: formId, organizationId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Signup form not found.');
    }
    if (existing.status === 'ARCHIVED') {
      throw new BadRequestException('Archived forms cannot be modified.');
    }
    if (dto.expectedVersion !== undefined && existing.version !== dto.expectedVersion) {
      throw new ConflictException('This form was modified by another session. Reload before saving.');
    }

    const merged = {
      targetListId: dto.targetListId !== undefined ? dto.targetListId : existing.targetListId,
      tagIds: dto.tagIds !== undefined ? dto.tagIds : existing.tagIds,
      fieldsConfig: dto.fieldsConfig !== undefined ? dto.fieldsConfig : existing.fieldsConfig,
    };
    const mappingErrors = await this._verifyOrgMappings(organizationId, merged);
    if (mappingErrors.length > 0) {
      throw new BadRequestException({
        code: 'INVALID_FORM_MAPPING',
        message: mappingErrors[0].message,
        errors: mappingErrors,
      });
    }

    try {
      const updated = await this.prisma.signupForm.update({
        where: { id: existing.id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.publicSlug !== undefined ? { publicSlug: dto.publicSlug } : {}),
          ...(dto.heading !== undefined ? { heading: dto.heading } : {}),
          ...(dto.description !== undefined ? { description: dto.description } : {}),
          ...(dto.submitButtonLabel !== undefined ? { submitButtonLabel: dto.submitButtonLabel } : {}),
          ...(dto.successMessage !== undefined ? { successMessage: dto.successMessage } : {}),
          ...(dto.redirectUrl !== undefined ? { redirectUrl: dto.redirectUrl } : {}),
          ...(dto.fieldsConfig !== undefined ? { fieldsConfig: dto.fieldsConfig } : {}),
          ...(dto.consentConfig !== undefined ? { consentConfig: dto.consentConfig } : {}),
          ...(dto.styleConfig !== undefined ? { styleConfig: dto.styleConfig } : {}),
          ...(dto.doubleOptInEnabled !== undefined ? { doubleOptInEnabled: dto.doubleOptInEnabled } : {}),
          ...(dto.targetListId !== undefined ? { targetListId: dto.targetListId } : {}),
          ...(dto.tagIds !== undefined ? { tagIds: Array.from(new Set(dto.tagIds)) } : {}),
          ...(dto.includeCatchAll !== undefined ? { includeCatchAll: dto.includeCatchAll } : {}),
          updatedByUserId: userId || null,
          version: { increment: 1 },
        },
        select: FORM_SUMMARY_SELECT,
      });
      return this._withEmbedInfo(updated);
    } catch (err) {
      if (err?.code === 'P2002') {
        throw new ConflictException('A form with this public slug already exists. Choose a unique slug.');
      }
      throw err;
    }
  }

  async duplicateForm(organizationId, userId, formId) {
    const existing = await this.prisma.signupForm.findFirst({
      where: { id: formId, organizationId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Signup form not found.');
    }
    const suffix = Date.now().toString(36).slice(-5);
    const nextSlug = `${existing.publicSlug}-copy-${suffix}`.slice(0, 120);
    const created = await this.prisma.signupForm.create({
      data: {
        organizationId,
        createdByUserId: userId || null,
        updatedByUserId: userId || null,
        name: `${existing.name} (Copy)`.slice(0, 150),
        publicSlug: nextSlug,
        status: 'DRAFT',
        version: 1,
        heading: existing.heading,
        description: existing.description,
        submitButtonLabel: existing.submitButtonLabel,
        successMessage: existing.successMessage,
        redirectUrl: existing.redirectUrl,
        fieldsConfig: existing.fieldsConfig,
        consentConfig: existing.consentConfig,
        styleConfig: existing.styleConfig,
        doubleOptInEnabled: existing.doubleOptInEnabled,
        targetListId: existing.targetListId,
        tagIds: existing.tagIds || [],
        includeCatchAll: existing.includeCatchAll,
      },
      select: FORM_SUMMARY_SELECT,
    });
    return this._withEmbedInfo(created);
  }

  async validateForm(organizationId, formId) {
    const form = await this.prisma.signupForm.findFirst({
      where: { id: formId, organizationId, deletedAt: null },
    });
    if (!form) throw new NotFoundException('Signup form not found.');
    const structural = validateFormConfiguration(form);
    const mappingErrors = await this._verifyOrgMappings(organizationId, form);
    const errors = [...structural.errors, ...mappingErrors];
    return {
      valid: errors.length === 0,
      errors,
      warnings: structural.warnings,
    };
  }

  async publishForm(organizationId, userId, formId) {
    const existing = await this.prisma.signupForm.findFirst({
      where: { id: formId, organizationId, deletedAt: null },
    });
    if (!existing) throw new NotFoundException('Signup form not found.');
    if (existing.status === 'ARCHIVED') {
      throw new BadRequestException('Archived forms cannot be published.');
    }

    const validation = await this.validateForm(organizationId, formId);
    if (!validation.valid) {
      throw new BadRequestException({
        code: 'FORM_VALIDATION_FAILED',
        message: validation.errors[0]?.message || 'Form validation failed.',
        errors: validation.errors,
        warnings: validation.warnings,
      });
    }

    const updated = await this.prisma.signupForm.update({
      where: { id: existing.id },
      data: {
        status: 'PUBLISHED',
        publishedAt: new Date(),
        pausedAt: null,
        updatedByUserId: userId || null,
        version: { increment: 1 },
      },
      select: FORM_SUMMARY_SELECT,
    });

    return { form: this._withEmbedInfo(updated), validation };
  }

  async pauseForm(organizationId, userId, formId) {
    const existing = await this.prisma.signupForm.findFirst({
      where: { id: formId, organizationId, deletedAt: null },
    });
    if (!existing) throw new NotFoundException('Signup form not found.');
    if (existing.status !== 'PUBLISHED') {
      throw new BadRequestException('Only PUBLISHED forms can be paused.');
    }
    const updated = await this.prisma.signupForm.update({
      where: { id: existing.id },
      data: {
        status: 'PAUSED',
        pausedAt: new Date(),
        updatedByUserId: userId || null,
      },
      select: FORM_SUMMARY_SELECT,
    });
    return this._withEmbedInfo(updated);
  }

  async archiveForm(organizationId, userId, formId) {
    const existing = await this.prisma.signupForm.findFirst({
      where: { id: formId, organizationId, deletedAt: null },
    });
    if (!existing) throw new NotFoundException('Signup form not found.');
    const updated = await this.prisma.signupForm.update({
      where: { id: existing.id },
      data: {
        status: 'ARCHIVED',
        archivedAt: new Date(),
        updatedByUserId: userId || null,
      },
      select: FORM_SUMMARY_SELECT,
    });
    return this._withEmbedInfo(updated);
  }

  async deleteForm(organizationId, formId) {
    const existing = await this.prisma.signupForm.findFirst({
      where: { id: formId, organizationId, deletedAt: null },
    });
    if (!existing) throw new NotFoundException('Signup form not found.');
    if (existing.status === 'PUBLISHED') {
      throw new BadRequestException('Pause or archive this form before deleting it.');
    }
    await this.prisma.signupForm.update({
      where: { id: existing.id },
      data: { deletedAt: new Date() },
    });
    return { deleted: true, formId: existing.id };
  }

  // -------------------------------------------------------------------------
  // Public Endpoints (No Auth, Strict Validation + Abuse Protection)
  // -------------------------------------------------------------------------

  async getPublicFormBySlug(slug) {
    const form = await this.prisma.signupForm.findFirst({
      where: {
        publicSlug: slug,
        status: 'PUBLISHED',
        deletedAt: null,
      },
      select: {
        publicSlug: true,
        heading: true,
        description: true,
        submitButtonLabel: true,
        fieldsConfig: true,
        consentConfig: true,
        styleConfig: true,
        doubleOptInEnabled: true,
      },
    });
    if (!form) {
      throw new NotFoundException('This signup form is unavailable or no longer published.');
    }
    return {
      ...form,
      honeypotFieldName: HONEYPOT_FIELD_NAME,
    };
  }

  async submitPublicForm(slug, body, meta = {}) {
    const form = await this.prisma.signupForm.findFirst({
      where: {
        publicSlug: slug,
        status: 'PUBLISHED',
        deletedAt: null,
      },
    });
    if (!form) {
      throw new NotFoundException('This signup form is unavailable or no longer published.');
    }

    const sourceHash = hashRequesterIdentifier(meta.ip, meta.userAgent);
    const rateCheck = await this.rateLimiter.checkLimit(`form:${form.organizationId}:${form.id}:${sourceHash}`, {
      windowMs: 60000,
      maxRequests: 10,
    });
    if (!rateCheck.allowed) {
      throw new HttpException(
        {
          code: 'RATE_LIMITED',
          message: 'Too many submissions. Please wait a moment and try again.',
          retryAfterSeconds: rateCheck.retryAfterSeconds,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // Honeypot bot protection (record SPAM_BLOCKED without creating contact or triggering automations)
    if (isHoneypotTriggered(body)) {
      const spamKey = buildSubmissionIdempotencyKey({
        formId: form.id,
        normalizedEmail: `spam_${sourceHash.slice(0, 12)}`,
        clientSubmissionId: `hp_${Date.now()}_${Math.random()}`,
      });
      await this.prisma.formSubmission.create({
        data: {
          organizationId: form.organizationId,
          formId: form.id,
          submissionKey: spamKey,
          emailNormalized: 'blocked@spam.invalid',
          status: 'SPAM_BLOCKED',
          errorCode: 'HONEYPOT_TRIGGERED',
          errorMessage: 'Automated submission blocked by honeypot field.',
          sourceHash,
        },
      }).catch(() => null);
      return {
        accepted: true,
        message: form.successMessage || 'Thank you for subscribing!',
        redirectUrl: null,
      };
    }

    const fields = Array.isArray(form.fieldsConfig) ? form.fieldsConfig : [];
    const rawValues = body?.values && typeof body.values === 'object' ? body.values : {};
    const sanitizedData = {};
    const contactUpdates = {};
    const customFieldUpdates = {};
    let normalizedEmail = '';

    for (const field of fields) {
      const val = rawValues[field.key];
      const isEmpty =
        val === undefined ||
        val === null ||
        (typeof val === 'string' && val.trim() === '');

      if (field.required && (isEmpty || (field.type === 'CHECKBOX' && val !== true))) {
        throw new BadRequestException({
          code: 'REQUIRED_FIELD_MISSING',
          message: `"${field.label}" is required.`,
          field: field.key,
        });
      }

      if (isEmpty) continue;

      let cleanVal = val;
      if (field.type === 'EMAIL') {
        normalizedEmail = normalizeEmail(String(val));
        if (!EMAIL_SIMPLE_REGEX.test(normalizedEmail)) {
          throw new BadRequestException({
            code: 'INVALID_EMAIL',
            message: 'Please enter a valid email address.',
            field: field.key,
          });
        }
        cleanVal = normalizedEmail;
      } else if (field.type === 'NUMBER') {
        const num = Number(val);
        if (!Number.isFinite(num)) {
          throw new BadRequestException(`"${field.label}" must be a valid number.`);
        }
        cleanVal = num;
      } else if (field.type === 'CHECKBOX') {
        cleanVal = Boolean(val);
      } else if (field.type === 'DROPDOWN' || field.type === 'RADIO') {
        const strVal = sanitizePlainText(String(val), 120);
        if (Array.isArray(field.options) && field.options.length > 0 && !field.options.includes(strVal)) {
          throw new BadRequestException(`Invalid option selected for "${field.label}".`);
        }
        cleanVal = strVal;
      } else if (field.type === 'DATE') {
        const strDate = String(val).trim();
        if (Number.isNaN(Date.parse(strDate))) {
          throw new BadRequestException(`"${field.label}" must be a valid date.`);
        }
        cleanVal = strDate.slice(0, 32);
      } else {
        cleanVal = sanitizePlainText(String(val), field.type === 'TEXTAREA' ? 2000 : 255);
      }

      sanitizedData[field.key] = cleanVal;

      if (field.mappingTarget === 'contact' && field.mappingKey && field.mappingKey !== 'email') {
        contactUpdates[field.mappingKey] = typeof cleanVal === 'boolean' ? String(cleanVal) : String(cleanVal);
      } else if (field.mappingTarget === 'custom' && field.mappingKey) {
        customFieldUpdates[field.mappingKey] = cleanVal;
      }
    }

    if (!normalizedEmail) {
      throw new BadRequestException('A valid email address is required.');
    }

    // Consent check (strictly separate from email verification)
    const consentCfg = form.consentConfig || DEFAULT_CONSENT_CONFIG;
    const explicitConsent = consentCfg.enabled && body?.consentAccepted === true;
    if (consentCfg.enabled && consentCfg.required && !explicitConsent) {
      throw new BadRequestException({
        code: 'CONSENT_REQUIRED',
        message: 'You must agree to the consent statement to submit this form.',
      });
    }

    const submissionKey = buildSubmissionIdempotencyKey({
      formId: form.id,
      normalizedEmail,
      clientSubmissionId: body?.clientSubmissionId,
    });

    const dupExisting = await this.prisma.formSubmission.findUnique({
      where: { submissionKey },
      select: { id: true, status: true },
    });
    if (dupExisting) {
      return {
        accepted: true,
        duplicate: true,
        message: form.successMessage || 'Your submission was already received.',
        redirectUrl: form.redirectUrl || null,
      };
    }

    const now = new Date();
    const consentEvidence = {
      enabled: Boolean(consentCfg.enabled),
      accepted: explicitConsent,
      checkboxText: consentCfg.checkboxText || null,
      version: consentCfg.version || 'v1',
      formSlug: form.publicSlug,
      recordedAt: now.toISOString(),
      sourceHash,
    };

    // 1) Check suppression list first
    const suppression = await this.suppression.isSuppressed(form.organizationId, normalizedEmail);

    // 2) Mandatory Email Verification Gate (fail closed if provider unavailable/unconfigured)
    let verificationRecord = null;
    let verificationError = null;
    try {
      const checkRes = await this.emailVerifier.checkSingleEmail(form.organizationId, {
        email: normalizedEmail,
        forceRecheck: false,
      });
      verificationRecord =
        checkRes?.verification || checkRes?.record || (checkRes?.status ? checkRes : null);
    } catch (err) {
      verificationError = {
        code: err?.response?.code || err?.code || 'VERIFICATION_UNAVAILABLE',
        message: 'Email verification service is temporarily unavailable. List membership held pending verification.',
      };
    }

    const decision = verificationRecord
      ? this.verificationPolicy.evaluateVerificationRecord(verificationRecord, { now })
      : null;

    const isCatchAllAllowed = Boolean(
      decision?.allowed && decision.status === 'CATCH_ALL' && form.includeCatchAll !== false,
    );
    const listEligible = Boolean(
      !suppression &&
        decision?.allowed &&
        (decision.status === 'VALID' || isCatchAllAllowed),
    );

    // 3) Find or create contact strictly inside the form's organization (never auto-upgrades DENIED/WITHDRAWN consent!)
    let contact = await this.prisma.contact.findFirst({
      where: {
        organizationId: form.organizationId,
        activeEmail: normalizedEmail,
        deletedAt: null,
      },
    });
    let contactCreated = false;
    let contactExisted = false;

    // When double opt-in is enabled, a submission alone does NOT grant consent yet!
    const grantConsentImmediately = Boolean(explicitConsent && !form.doubleOptInEnabled);

    if (contact) {
      contactExisted = true;
      const updateData = { ...contactUpdates };
      if (Object.keys(customFieldUpdates).length > 0) {
        updateData.customFields = {
          ...(contact.customFields && typeof contact.customFields === 'object'
            ? contact.customFields
            : {}),
          ...customFieldUpdates,
        };
      }
      // Only grant consent if explicitly accepted, double opt-in is NOT pending, AND prior consent is UNKNOWN
      if (grantConsentImmediately && contact.consentStatus === 'UNKNOWN') {
        updateData.consentStatus = 'GRANTED';
        updateData.consentSource = `form:${form.publicSlug}`;
        updateData.consentedAt = now;
        updateData.consentUpdatedAt = now;
      }
      if (Object.keys(updateData).length > 0) {
        contact = await this.prisma.contact.update({
          where: { id: contact.id },
          data: updateData,
        });
      }
    } else {
      contactCreated = true;
      contact = await this.prisma.contact.create({
        data: {
          organizationId: form.organizationId,
          email: normalizedEmail,
          activeEmail: normalizedEmail,
          ...contactUpdates,
          customFields: Object.keys(customFieldUpdates).length > 0 ? customFieldUpdates : undefined,
          status: suppression ? 'UNSUBSCRIBED' : grantConsentImmediately ? 'SUBSCRIBED' : 'PENDING',
          consentStatus: grantConsentImmediately ? 'GRANTED' : 'UNKNOWN',
          consentSource: grantConsentImmediately ? `form:${form.publicSlug}` : null,
          consentedAt: grantConsentImmediately ? now : null,
          consentUpdatedAt: grantConsentImmediately ? now : null,
          ...(verificationRecord
            ? {
                verificationStatus: verificationRecord.status,
                verificationSubStatus: verificationRecord.subStatus || 'NONE',
                verifiedAt: verificationRecord.verifiedAt || now,
              }
            : {}),
        },
      });
    }

    // 4) Add to target ContactList ONLY when mandatory verification gate passes & not suppressed
    let listAdded = false;
    if (form.targetListId && listEligible) {
      await this.prisma.contactListMember.createMany({
        data: [
          {
            organizationId: form.organizationId,
            contactId: contact.id,
            contactListId: form.targetListId,
          },
        ],
        skipDuplicates: true,
      });
      listAdded = true;
    }

    // 5) Apply validated organization tags
    const formTagIds = Array.isArray(form.tagIds) ? form.tagIds : [];
    if (formTagIds.length > 0) {
      const ownedTags = await this.prisma.tag.findMany({
        where: { organizationId: form.organizationId, id: { in: formTagIds } },
        select: { id: true },
      });
      if (ownedTags.length > 0) {
        await this.prisma.contactTag.createMany({
          data: ownedTags.map((t) => ({
            organizationId: form.organizationId,
            contactId: contact.id,
            tagId: t.id,
          })),
          skipDuplicates: true,
        });
      }
    }

    // 6) Determine final submission status (transparent, never fabricated)
    let submissionStatus = 'ACCEPTED';
    let errorCode = null;
    let errorMessage = null;
    let processingNotes = null;

    if (suppression) {
      submissionStatus = 'SUPPRESSED';
      errorCode = 'SUPPRESSED_EMAIL';
      errorMessage = 'Email is on the organization suppression list; list addition blocked.';
    } else if (verificationError) {
      submissionStatus = 'PENDING_VERIFICATION';
      errorCode = verificationError.code;
      errorMessage = verificationError.message;
    } else if (decision && !decision.allowed) {
      submissionStatus = decision.status === 'UNKNOWN' ? 'PENDING_VERIFICATION' : 'REJECTED';
      errorCode = decision.code;
      errorMessage = decision.reason;
    } else if (decision?.status === 'CATCH_ALL' && form.includeCatchAll === false) {
      submissionStatus = 'REJECTED';
      errorCode = 'CATCH_ALL_EXCLUDED';
      errorMessage = 'Catch-all addresses are disabled for this form; list addition blocked.';
    }

    const smtpEnabled = Boolean(this.configService.get('campaignSending.smtpEnabled'));
    const doubleOptInPending = Boolean(form.doubleOptInEnabled);
    if (doubleOptInPending && !smtpEnabled) {
      processingNotes =
        'Double opt-in confirmation is pending because email delivery is disabled (SMTP_ENABLED=false).';
    }

    const eventDate = now.toISOString().slice(0, 10);
    const submission = await this.prisma.$transaction(async (tx) => {
      const subRow = await tx.formSubmission.create({
        data: {
          organizationId: form.organizationId,
          formId: form.id,
          contactId: contact.id,
          submissionKey,
          emailNormalized: normalizedEmail,
          status: submissionStatus,
          contactCreated,
          contactExisted,
          listAdded,
          verificationStatus: verificationRecord?.status || null,
          verificationSub: verificationRecord?.subStatus || null,
          verificationWarning: decision?.warning || null,
          consentGranted: grantConsentImmediately && !suppression && contact.consentStatus === 'GRANTED',
          consentEvidence,
          doubleOptInPending,
          optInStatus: doubleOptInPending ? 'PENDING' : null,
          submittedData: sanitizedData,
          processingNotes,
          errorCode,
          errorMessage,
          sourceHash,
          submittedAt: now,
        },
      });

      await tx.pageAnalyticsEvent
        .create({
          data: {
            organizationId: form.organizationId,
            formId: form.id,
            eventType: 'FORM_SUBMISSION',
            visitorHash: sourceHash,
            eventDate,
            dedupeKey: `FORM_SUBMISSION:${subRow.id}`,
            occurredAt: now,
          },
        })
        .catch(() => null);

      await recordOutboxWebhookEvent(tx, {
        organizationId: form.organizationId,
        eventType: 'form.submitted',
        eventKey: `form.submitted:${subRow.id}`,
        occurredAt: now,
        data: {
          formId: form.id,
          formSlug: form.publicSlug,
          submissionId: subRow.id,
          contactId: contact.id,
          status: subRow.status,
          listAdded: subRow.listAdded,
          consentGranted: subRow.consentGranted,
          doubleOptInPending: subRow.doubleOptInPending,
        },
      });

      return subRow;
    });

    // Create cryptographically secure single-use double opt-in token if enabled
    if (doubleOptInPending && !suppression) {
      await this.doubleOptIn.createPendingConfirmation({
        organizationId: form.organizationId,
        contactId: contact.id,
        formId: form.id,
        submissionId: submission.id,
        consentSource: `form:${form.publicSlug}`,
        consentEvidence,
      });
    }

    // 7) Emit FORM_SUBMITTED automation trigger (IDs only, unique eventKey prevents duplicates)
    emitAutomationTrigger({
      organizationId: form.organizationId,
      triggerType: 'FORM_SUBMITTED',
      contactId: contact.id,
      formId: form.id,
      eventKey: `FORM_SUBMITTED:${submission.id}`,
    });

    return {
      accepted: true,
      doubleOptInPending,
      message: doubleOptInPending
        ? `${form.successMessage} ${smtpEnabled ? 'Please check your email to confirm.' : '(Confirmation email is currently pending while SMTP delivery is disabled.)'}`
        : form.successMessage || 'Thank you for subscribing!',
      redirectUrl: form.redirectUrl || null,
    };
  }

  // -------------------------------------------------------------------------
  // Submissions Reporting & CSV Export (Formula-Injection Safe)
  // -------------------------------------------------------------------------

  async getSubmissionsSummary(organizationId, formId) {
    const form = await this.prisma.signupForm.findFirst({
      where: { id: formId, organizationId, deletedAt: null },
      select: { id: true },
    });
    if (!form) throw new NotFoundException('Signup form not found.');

    const [groups, contactsCreated, contactsExisting, listAdded, catchAllCount] =
      await Promise.all([
        this.prisma.formSubmission.groupBy({
          by: ['status'],
          where: { organizationId, formId },
          _count: { _all: true },
        }),
        this.prisma.formSubmission.count({
          where: { organizationId, formId, contactCreated: true },
        }),
        this.prisma.formSubmission.count({
          where: { organizationId, formId, contactExisted: true },
        }),
        this.prisma.formSubmission.count({
          where: { organizationId, formId, listAdded: true },
        }),
        this.prisma.formSubmission.count({
          where: { organizationId, formId, verificationStatus: 'CATCH_ALL' },
        }),
      ]);

    const byStatus = Object.fromEntries(groups.map((g) => [g.status, g._count._all]));
    const total = Object.values(byStatus).reduce((sum, n) => sum + n, 0);

    return {
      totalSubmissions: total,
      accepted: byStatus.ACCEPTED || 0,
      pendingVerification: byStatus.PENDING_VERIFICATION || 0,
      rejected: byStatus.REJECTED || 0,
      suppressed: byStatus.SUPPRESSED || 0,
      duplicate: byStatus.DUPLICATE || 0,
      spamBlocked: byStatus.SPAM_BLOCKED || 0,
      contactsCreated,
      contactsExisting,
      listAdded,
      catchAllCount,
      verificationFailures: (byStatus.REJECTED || 0) + (byStatus.PENDING_VERIFICATION || 0),
    };
  }

  async listSubmissions(organizationId, formId, query = {}) {
    const form = await this.prisma.signupForm.findFirst({
      where: { id: formId, organizationId, deletedAt: null },
      select: { id: true },
    });
    if (!form) throw new NotFoundException('Signup form not found.');

    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const where = { organizationId, formId };
    if (query.status) where.status = query.status;
    if (query.search) {
      where.emailNormalized = { contains: query.search.trim().toLowerCase() };
    }

    const [items, total] = await Promise.all([
      this.prisma.formSubmission.findMany({
        where,
        orderBy: [{ submittedAt: 'desc' }],
        skip,
        take: limit,
        select: {
          id: true,
          contactId: true,
          emailNormalized: true,
          status: true,
          contactCreated: true,
          contactExisted: true,
          listAdded: true,
          verificationStatus: true,
          verificationSub: true,
          verificationWarning: true,
          consentGranted: true,
          consentEvidence: true,
          doubleOptInPending: true,
          optInStatus: true,
          optInConfirmedAt: true,
          submittedData: true,
          processingNotes: true,
          errorCode: true,
          errorMessage: true,
          submittedAt: true,
        },
      }),
      this.prisma.formSubmission.count({ where }),
    ]);

    return {
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  async exportSubmissionsCsv(organizationId, formId, query = {}) {
    const form = await this.prisma.signupForm.findFirst({
      where: { id: formId, organizationId, deletedAt: null },
      select: { id: true, publicSlug: true },
    });
    if (!form) throw new NotFoundException('Signup form not found.');

    const where = { organizationId, formId };
    if (query.status) where.status = query.status;

    const rows = await this.prisma.formSubmission.findMany({
      where,
      orderBy: [{ submittedAt: 'desc' }],
      take: 5000,
    });

    const headers = [
      'submittedAt',
      'email',
      'status',
      'contactCreated',
      'listAdded',
      'verificationStatus',
      'verificationSub',
      'consentGranted',
      'doubleOptInPending',
      'errorCode',
      'errorMessage',
    ];
    const lines = [headers.join(',')];
    for (const r of rows) {
      lines.push(
        [
          escapeCsvCell(r.submittedAt ? new Date(r.submittedAt).toISOString() : ''),
          escapeCsvCell(r.emailNormalized),
          escapeCsvCell(r.status),
          escapeCsvCell(r.contactCreated ? 'YES' : 'NO'),
          escapeCsvCell(r.listAdded ? 'YES' : 'NO'),
          escapeCsvCell(r.verificationStatus || ''),
          escapeCsvCell(r.verificationSub || ''),
          escapeCsvCell(r.consentGranted ? 'YES' : 'NO'),
          escapeCsvCell(r.doubleOptInPending ? 'YES' : 'NO'),
          escapeCsvCell(r.errorCode || ''),
          escapeCsvCell(r.errorMessage || ''),
        ].join(','),
      );
    }

    return {
      filename: `form-submissions-${form.publicSlug}.csv`,
      csv: `\uFEFF${lines.join('\r\n')}`,
    };
  }
}
