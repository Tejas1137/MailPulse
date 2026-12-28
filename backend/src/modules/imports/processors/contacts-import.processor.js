import { z } from 'zod';
import {
  DEFAULT_BATCH_SIZE,
  MAX_STORED_ERRORS_PER_JOB,
} from '../imports.constants';
import {
  normalizeEmail,
  validateCustomFieldsAgainstDefinitions,
} from '../../contacts/contacts.schemas';
import { EmailVerificationPolicyService } from '../../email-verifier/email-verification-policy.service';

const defaultVerificationPolicy = new EmailVerificationPolicyService(null);
const emailValidator = z.string().email();
const VALID_CONSENT = new Set(['UNKNOWN', 'GRANTED', 'DENIED', 'WITHDRAWN']);

function emptyVerificationSummary() {
  return {
    validCount: 0,
    catchAllCount: 0,
    invalidCount: 0,
    unknownCount: 0,
    spamtrapCount: 0,
    abuseCount: 0,
    doNotMailCount: 0,
    disposableCount: 0,
    roleBasedCount: 0,
    otherRejectedCount: 0,
    unverifiedCount: 0,
    expiredCount: 0,
    providerErrorCount: 0,
  };
}

function mergeVerificationSummary(target, delta) {
  for (const key of Object.keys(target)) {
    target[key] += delta?.[key] || 0;
  }
}

function coerceCustomValue(raw, fieldType) {
  if (raw === '' || raw === null || raw === undefined) return null;
  if (fieldType === 'NUMBER') {
    const num = Number(raw);
    return Number.isFinite(num) ? num : raw;
  }
  if (fieldType === 'BOOLEAN') {
    const lower = String(raw).trim().toLowerCase();
    if (['true', '1', 'yes', 'y'].includes(lower)) return true;
    if (['false', '0', 'no', 'n'].includes(lower)) return false;
    return raw;
  }
  return String(raw).trim();
}

/**
 * Intentionally ignores any client-supplied verification columns
 * (e.g. verified, isVerified, verificationStatus, emailStatus).
 * Only server-side EmailVerification records can authorize an email.
 */
export function extractMappedContactRow(rawValues, mapping, customFieldDefs) {
  const get = (field) => {
    const col = mapping?.[field];
    if (!col) return '';
    return rawValues[col] !== undefined && rawValues[col] !== null
      ? String(rawValues[col]).trim()
      : '';
  };

  const customFields = {};
  for (const def of customFieldDefs) {
    const col = mapping?.[`cf:${def.key}`];
    if (!col) continue;
    const raw = rawValues[col];
    if (raw !== undefined && raw !== null && String(raw).trim() !== '') {
      customFields[def.key] = coerceCustomValue(raw, def.fieldType);
    }
  }

  return {
    email: normalizeEmail(get('email')),
    firstName: get('firstName') || undefined,
    lastName: get('lastName') || undefined,
    phone: get('phone') || undefined,
    company: get('company') || undefined,
    jobTitle: get('jobTitle') || undefined,
    country: get('country') || undefined,
    timezone: get('timezone') || undefined,
    consentStatus: get('consentStatus').toUpperCase() || undefined,
    consentSource: get('consentSource') || undefined,
    customFields,
  };
}

export function validateContactRow(mapped, config, customFieldDefs) {
  if (!mapped.email || !emailValidator.safeParse(mapped.email).success) {
    return { ok: false, errorCode: 'INVALID_EMAIL', message: 'Invalid or missing email address.' };
  }

  const defaultConsent = config?.defaultConsentStatus || 'UNKNOWN';
  const consentStatus = mapped.consentStatus || defaultConsent;
  if (!VALID_CONSENT.has(consentStatus)) {
    return {
      ok: false,
      errorCode: 'INVALID_CONSENT',
      message: `Invalid consentStatus "${consentStatus}".`,
    };
  }

  const consentSource = mapped.consentSource || config?.defaultConsentSource || null;
  if (consentStatus === 'GRANTED' && !consentSource) {
    return {
      ok: false,
      errorCode: 'MISSING_CONSENT_SOURCE',
      message: 'GRANTED consent requires a valid consentSource.',
    };
  }

  let validatedCustomFields = null;
  if (customFieldDefs.length > 0 || Object.keys(mapped.customFields).length > 0) {
    try {
      validatedCustomFields = validateCustomFieldsAgainstDefinitions(
        mapped.customFields,
        customFieldDefs,
        { enforceRequired: config?.mode !== 'UPDATE_EXISTING' },
      );
    } catch (err) {
      return {
        ok: false,
        errorCode: 'INVALID_CUSTOM_FIELD',
        message: err?.message || 'Custom field validation failed.',
      };
    }
  }

  return {
    ok: true,
    data: {
      email: mapped.email,
      firstName: mapped.firstName ? mapped.firstName.slice(0, 100) : null,
      lastName: mapped.lastName ? mapped.lastName.slice(0, 100) : null,
      phone: mapped.phone ? mapped.phone.slice(0, 40) : null,
      company: mapped.company ? mapped.company.slice(0, 150) : null,
      jobTitle: mapped.jobTitle ? mapped.jobTitle.slice(0, 120) : null,
      country: mapped.country ? mapped.country.slice(0, 100) : null,
      timezone: mapped.timezone ? mapped.timezone.slice(0, 64) : null,
      consentStatus,
      consentSource: consentSource ? String(consentSource).slice(0, 100) : null,
      customFields: validatedCustomFields,
    },
  };
}

export async function validateContactsImport(
  prisma,
  organizationId,
  rows,
  mapping,
  config = {},
  verificationPolicy = defaultVerificationPolicy,
) {
  const customFieldDefs = await prisma.customFieldDefinition.findMany({
    where: { organizationId },
    select: { id: true, key: true, fieldType: true, options: true, isRequired: true },
  });

  const emails = new Set();
  const duplicateEmails = new Set();
  const syntaxValidEntries = [];
  let invalidRows = 0;
  const sampleErrors = [];

  for (const row of rows) {
    const mapped = extractMappedContactRow(row.values, mapping, customFieldDefs);
    const check = validateContactRow(mapped, config, customFieldDefs);
    if (!check.ok) {
      invalidRows += 1;
      if (sampleErrors.length < 25) {
        sampleErrors.push({
          rowNumber: row.rowNumber,
          email: mapped.email || null,
          errorCode: check.errorCode,
          message: check.message,
        });
      }
      continue;
    }

    if (emails.has(check.data.email)) {
      duplicateEmails.add(check.data.email);
      invalidRows += 1;
      if (sampleErrors.length < 25) {
        sampleErrors.push({
          rowNumber: row.rowNumber,
          email: check.data.email,
          errorCode: 'DUPLICATE_IN_FILE',
          message: 'Duplicate email address inside uploaded file.',
        });
      }
      continue;
    }

    emails.add(check.data.email);
    syntaxValidEntries.push({ rowNumber: row.rowNumber, email: check.data.email });
  }

  // Mandatory server-side verification evaluation (never trusts uploaded file flags).
  const verificationSummary = emptyVerificationSummary();
  const approvedEmails = [];

  for (let i = 0; i < syntaxValidEntries.length; i += 500) {
    const slice = syntaxValidEntries.slice(i, i + 500);
    const evaluation = await verificationPolicy.evaluateEmailsForContactList(
      prisma,
      organizationId,
      slice.map((s) => s.email),
    );
    mergeVerificationSummary(
      verificationSummary,
      verificationPolicy.summarizeDecisions(evaluation),
    );
    for (const a of evaluation.approved) approvedEmails.push(a.email);

    const rejectedMap = new Map(evaluation.rejected.map((r) => [r.email, r]));
    for (const entry of slice) {
      const rej = rejectedMap.get(entry.email);
      if (rej) {
        invalidRows += 1;
        if (sampleErrors.length < 25) {
          sampleErrors.push({
            rowNumber: entry.rowNumber,
            email: entry.email,
            errorCode: rej.code,
            message: rej.reason,
          });
        }
      }
    }
  }

  let existingCount = 0;
  for (let i = 0; i < approvedEmails.length; i += 500) {
    const slice = approvedEmails.slice(i, i + 500);
    existingCount += await prisma.contact.count({
      where: {
        organizationId,
        deletedAt: null,
        activeEmail: { in: slice },
      },
    });
  }

  return {
    totalRows: rows.length,
    validRows: approvedEmails.length,
    invalidRows,
    duplicateInFile: duplicateEmails.size,
    existingMatches: existingCount,
    newContactsEstimate: Math.max(0, approvedEmails.length - existingCount),
    verificationSummary,
    sampleErrors,
  };
}

export async function processContactsImport({
  prisma,
  job,
  rows,
  isCancelled,
  verificationPolicy = defaultVerificationPolicy,
  emailVerifierService = null,
}) {
  const organizationId = job.organizationId;
  const mapping = job.columnMapping || {};
  const config = job.config || {};
  const mode = config.mode || 'CREATE_AND_UPDATE';
  const batchSize = Math.min(Math.max(Number(config.batchSize) || DEFAULT_BATCH_SIZE, 10), 500);

  const customFieldDefs = await prisma.customFieldDefinition.findMany({
    where: { organizationId },
    select: { id: true, key: true, fieldType: true, options: true, isRequired: true },
  });

  // Reset previous errors on retry to keep report idempotent
  await prisma.importError.deleteMany({
    where: { organizationId, importJobId: job.id },
  });

  const seenEmails = new Set();
  const verificationSummary = emptyVerificationSummary();
  const counters = {
    processedRows: 0,
    validRows: 0,
    invalidRows: 0,
    successfulRows: 0,
    failedRows: 0,
    skippedRows: 0,
    createdCount: 0,
    updatedCount: 0,
    duplicateCount: 0,
  };
  let storedErrors = 0;
  const pendingErrors = [];

  const flushErrors = async () => {
    if (pendingErrors.length === 0) return;
    await prisma.importError.createMany({ data: pendingErrors.splice(0, pendingErrors.length) });
  };

  const recordError = (rowNumber, email, errorCode, message, rawData) => {
    if (storedErrors >= MAX_STORED_ERRORS_PER_JOB) return;
    storedErrors += 1;
    pendingErrors.push({
      organizationId,
      importJobId: job.id,
      rowNumber,
      email: email ? String(email).slice(0, 255) : null,
      errorCode,
      message: String(message).slice(0, 500),
      rawData: rawData || null,
    });
  };

  for (let i = 0; i < rows.length; i += batchSize) {
    if (await isCancelled()) {
      await flushErrors();
      return { cancelled: true, counters, verificationSummary };
    }

    const batch = rows.slice(i, i + batchSize);
    const parsedBatch = [];

    for (const row of batch) {
      counters.processedRows += 1;
      const mapped = extractMappedContactRow(row.values, mapping, customFieldDefs);
      const check = validateContactRow(mapped, config, customFieldDefs);
      if (!check.ok) {
        counters.invalidRows += 1;
        counters.failedRows += 1;
        recordError(row.rowNumber, mapped.email, check.errorCode, check.message, row.values);
        continue;
      }

      if (seenEmails.has(check.data.email)) {
        counters.duplicateCount += 1;
        counters.skippedRows += 1;
        recordError(
          row.rowNumber,
          check.data.email,
          'DUPLICATE_IN_FILE',
          'Duplicate email address within the same file.',
          row.values,
        );
        continue;
      }
      seenEmails.add(check.data.email);
      parsedBatch.push({ rowNumber: row.rowNumber, data: check.data, raw: row.values });
    }

    if (parsedBatch.length > 0) {
      const batchEmails = parsedBatch.map((b) => b.data.email);

      // Mandatory server-side Email Verification Gate for imported contacts.
      // Step A: Reuse any fresh verification records strictly scoped to this organization.
      const evaluation = await verificationPolicy.evaluateEmailsForContactList(
        prisma,
        organizationId,
        batchEmails,
      );

      const approvedByEmail = new Map(evaluation.approved.map((a) => [a.email, a]));
      const rejectedByEmail = new Map(evaluation.rejected.map((r) => [r.email, r]));

      // Step B: For missing/expired verifications, invoke the existing verifier service
      // when available. Fail closed if provider is unconfigured, times out, or errors.
      const finalApproved = [];
      const finalRejected = [];
      let batchProviderErrors = 0;

      for (const item of parsedBatch) {
        const email = item.data.email;
        const alreadyApproved = approvedByEmail.get(email);
        if (alreadyApproved) {
          finalApproved.push(alreadyApproved);
          continue;
        }

        const initialRejection = rejectedByEmail.get(email);
        const needsCheck =
          initialRejection &&
          (initialRejection.code === 'UNVERIFIED' ||
            initialRejection.code === 'VERIFICATION_EXPIRED');

        if (needsCheck && emailVerifierService) {
          try {
            const fresh = await emailVerifierService.checkSingleEmail(organizationId, {
              email,
              forceRecheck: initialRejection.code === 'VERIFICATION_EXPIRED',
            });
            const decision = fresh?.policy || verificationPolicy.evaluateVerificationRecord(fresh);
            if (decision.allowed) {
              approvedByEmail.set(email, { email, ...decision });
              rejectedByEmail.delete(email);
              finalApproved.push({ email, ...decision });
              continue;
            }
            rejectedByEmail.set(email, { email, ...decision });
            finalRejected.push({ email, ...decision });
            continue;
          } catch (err) {
            batchProviderErrors += 1;
            const errCode =
              err?.response?.code ||
              (err?.status === 503 ? 'PROVIDER_NOT_CONFIGURED' : 'PROVIDER_ERROR');
            const errReason =
              err?.response?.message ||
              err?.message ||
              'Email verification provider unavailable; row held.';
            rejectedByEmail.set(email, {
              email,
              allowed: false,
              code: errCode,
              reason: errReason,
            });
            continue;
          }
        }

        if (initialRejection) {
          finalRejected.push(initialRejection);
        }
      }

      mergeVerificationSummary(
        verificationSummary,
        verificationPolicy.summarizeDecisions({
          approved: finalApproved,
          rejected: finalRejected,
        }),
      );
      verificationSummary.providerErrorCount += batchProviderErrors;

      const eligibleBatch = [];
      for (const item of parsedBatch) {
        const rej = rejectedByEmail.get(item.data.email);
        if (rej) {
          counters.invalidRows += 1;
          counters.failedRows += 1;
          counters.skippedRows += 1;
          recordError(item.rowNumber, item.data.email, rej.code, rej.reason, item.raw);
          continue;
        }
        counters.validRows += 1;
        eligibleBatch.push({ ...item, verification: approvedByEmail.get(item.data.email) });
      }

      if (eligibleBatch.length > 0) {
        const existingRows = await prisma.contact.findMany({
          where: {
            organizationId,
            deletedAt: null,
            activeEmail: { in: eligibleBatch.map((b) => b.data.email) },
          },
          select: {
            id: true,
            activeEmail: true,
            email: true,
            status: true,
            consentStatus: true,
            consentSource: true,
            consentedAt: true,
            customFields: true,
          },
        });
        const existingByEmail = new Map(existingRows.map((e) => [e.activeEmail, e]));
        const now = new Date();

        for (const item of eligibleBatch) {
          const d = item.data;
          const verif = item.verification;
          const existing = existingByEmail.get(d.email);

          try {
            if (existing) {
              if (mode === 'CREATE_ONLY' || mode === 'SKIP_EXISTING') {
                counters.duplicateCount += 1;
                counters.skippedRows += 1;
                continue;
              }

              // NEVER silently re-grant WITHDRAWN or DENIED consent during import!
              const protectedConsent =
                existing.consentStatus === 'WITHDRAWN' || existing.consentStatus === 'DENIED';
              const nextConsentStatus = protectedConsent
                ? existing.consentStatus
                : d.consentStatus !== 'UNKNOWN'
                  ? d.consentStatus
                  : existing.consentStatus;
              const nextConsentSource = protectedConsent
                ? existing.consentSource
                : d.consentSource || existing.consentSource;
              const consentChanged = nextConsentStatus !== existing.consentStatus;

              const mergedCustom =
                d.customFields || existing.customFields
                  ? {
                      ...(existing.customFields && typeof existing.customFields === 'object'
                        ? existing.customFields
                        : {}),
                      ...(d.customFields || {}),
                    }
                  : null;

              const updateData = {
                consentStatus: nextConsentStatus,
                consentSource: nextConsentSource,
                customFields: mergedCustom,
                verificationStatus: verif?.status || undefined,
                verificationSubStatus: verif?.subStatus || undefined,
                verifiedAt: now,
              };
              if (d.firstName !== null) updateData.firstName = d.firstName;
              if (d.lastName !== null) updateData.lastName = d.lastName;
              if (d.phone !== null) updateData.phone = d.phone;
              if (d.company !== null) updateData.company = d.company;
              if (d.jobTitle !== null) updateData.jobTitle = d.jobTitle;
              if (d.country !== null) updateData.country = d.country;
              if (d.timezone !== null) updateData.timezone = d.timezone;
              if (consentChanged) {
                updateData.consentUpdatedAt = now;
                if (nextConsentStatus === 'GRANTED') updateData.consentedAt = now;
              }

              await prisma.contact.update({
                where: { id: existing.id },
                data: updateData,
              });
              counters.updatedCount += 1;
              counters.successfulRows += 1;
            } else {
              if (mode === 'UPDATE_EXISTING') {
                counters.skippedRows += 1;
                continue;
              }

              await prisma.contact.create({
                data: {
                  organizationId,
                  email: d.email,
                  activeEmail: d.email,
                  firstName: d.firstName,
                  lastName: d.lastName,
                  // Always start imported contacts safely as PENDING; never auto-subscribe.
                  status: 'PENDING',
                  phone: d.phone,
                  company: d.company,
                  jobTitle: d.jobTitle,
                  country: d.country,
                  timezone: d.timezone,
                  customFields: d.customFields,
                  consentStatus: d.consentStatus,
                  consentSource: d.consentSource,
                  consentedAt: d.consentStatus === 'GRANTED' ? now : null,
                  consentUpdatedAt: d.consentStatus !== 'UNKNOWN' ? now : null,
                  verificationStatus: verif?.status || null,
                  verificationSubStatus: verif?.subStatus || null,
                  verifiedAt: verif ? now : null,
                },
              });
              counters.createdCount += 1;
              counters.successfulRows += 1;
            }
          } catch (err) {
            counters.failedRows += 1;
            recordError(
              item.rowNumber,
              d.email,
              err?.code === 'P2002' ? 'DUPLICATE_EMAIL' : 'DB_ERROR',
              err?.code === 'P2002'
                ? 'Duplicate active email already exists.'
                : 'Failed to save contact record.',
              item.raw,
            );
          }
        }
      }
    }

    await flushErrors();
    await prisma.importJob.update({
      where: { id: job.id },
      data: { ...counters, verificationSummary },
    });
  }

  return { cancelled: false, counters, verificationSummary };
}
