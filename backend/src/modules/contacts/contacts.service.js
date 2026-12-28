import {
  ConflictException,
  Dependencies,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { emitAutomationTrigger } from '../automations/automation-events.bus';
import { recordOutboxWebhookEvent } from '../developer/webhook-outbox.util';
import { EntitlementService } from '../billing/entitlement.service';
import { USAGE_METRICS } from '../billing/billing.constants';
import {
  normalizeEmail,
  resolveConsentAndStatus,
  validateCustomFieldsAgainstDefinitions,
} from './contacts.schemas';

const CONTACT_BASE_SELECT = Object.freeze({
  id: true,
  organizationId: true,
  email: true,
  firstName: true,
  lastName: true,
  status: true,
  phone: true,
  company: true,
  jobTitle: true,
  country: true,
  state: true,
  city: true,
  timezone: true,
  customFields: true,
  consentStatus: true,
  consentSource: true,
  consentedAt: true,
  consentUpdatedAt: true,
  verificationStatus: true,
  verificationSubStatus: true,
  verifiedAt: true,
  createdAt: true,
  updatedAt: true,
});

const CONTACT_DETAIL_SELECT = Object.freeze({
  ...CONTACT_BASE_SELECT,
  listMemberships: {
    where: {
      contactList: { deletedAt: null },
    },
    select: {
      createdAt: true,
      contactList: {
        select: { id: true, name: true, description: true },
      },
    },
  },
  tagAssignments: {
    select: {
      createdAt: true,
      tag: {
        select: { id: true, name: true, color: true },
      },
    },
  },
});

function formatContactDetail(row) {
  if (!row) return row;
  const { listMemberships, tagAssignments, ...base } = row;
  return {
    ...base,
    lists: Array.isArray(listMemberships)
      ? listMemberships.map((m) => ({
          ...m.contactList,
          assignedAt: m.createdAt,
        }))
      : [],
    tags: Array.isArray(tagAssignments)
      ? tagAssignments.map((a) => ({
          ...a.tag,
          assignedAt: a.createdAt,
        }))
      : [],
  };
}

@Injectable()
@Dependencies(PrismaService, EntitlementService)
export class ContactsService {
  constructor(prismaService, entitlementService = null) {
    this.prisma = prismaService;
    this.entitlements = entitlementService;
  }

  async _getCustomFieldDefinitions(organizationId) {
    return this.prisma.customFieldDefinition.findMany({
      where: { organizationId },
      select: {
        id: true,
        key: true,
        fieldType: true,
        options: true,
        isRequired: true,
      },
    });
  }

  async listContacts(organizationId, query = {}) {
    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const where = {
      organizationId,
      deletedAt: null,
    };

    if (query.status) {
      where.status = query.status;
    }

    if (query.consentStatus) {
      where.consentStatus = query.consentStatus;
    }

    if (query.search) {
      const term = query.search.trim();
      where.OR = [
        { email: { contains: term } },
        { firstName: { contains: term } },
        { lastName: { contains: term } },
      ];
    }

    if (query.listId) {
      where.listMemberships = {
        some: {
          organizationId,
          contactListId: query.listId,
          contactList: { deletedAt: null },
        },
      };
    }

    if (query.tagId) {
      where.tagAssignments = {
        some: {
          organizationId,
          tagId: query.tagId,
        },
      };
    }

    const sortDir = query.sortOrder === 'asc' ? 'asc' : 'desc';
    const orderBy =
      query.sortBy === 'name'
        ? [{ firstName: sortDir }, { lastName: sortDir }, { createdAt: 'desc' }]
        : [{ createdAt: sortDir }];

    const [items, total] = await Promise.all([
      this.prisma.contact.findMany({
        where,
        select: CONTACT_BASE_SELECT,
        orderBy,
        skip,
        take: limit,
      }),
      this.prisma.contact.count({ where }),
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

  async createContact(organizationId, dto) {
    const email = normalizeEmail(dto.email);

    const existing = await this.prisma.contact.findFirst({
      where: {
        organizationId,
        activeEmail: email,
        deletedAt: null,
      },
      select: { id: true },
    });

    if (existing) {
      throw new ConflictException('A contact with this email already exists in this organization.');
    }

    const definitions = await this._getCustomFieldDefinitions(organizationId);
    const customFields = validateCustomFieldsAgainstDefinitions(
      dto.customFields,
      definitions,
      { enforceRequired: true },
    );

    const consent = resolveConsentAndStatus({ existing: null, input: dto });

    const createWithOutbox = async (tx) => {
      if (this.entitlements) {
        await this.entitlements.assertWithinLimit(organizationId, USAGE_METRICS.ACTIVE_CONTACTS, {
          increment: 1,
          db: tx,
        });
      }

      const contactRow = await tx.contact.create({
        data: {
          organizationId,
          email,
          activeEmail: email,
          firstName: dto.firstName ?? null,
          lastName: dto.lastName ?? null,
          phone: dto.phone ?? null,
          company: dto.company ?? null,
          jobTitle: dto.jobTitle ?? null,
          country: dto.country ?? null,
          state: dto.state ?? null,
          city: dto.city ?? null,
          timezone: dto.timezone ?? null,
          customFields,
          ...consent,
        },
        select: CONTACT_DETAIL_SELECT,
      });

      await recordOutboxWebhookEvent(tx, {
        organizationId,
        eventType: 'contact.created',
        eventKey: `contact.created:${contactRow.id}`,
        data: {
          contactId: contactRow.id,
          email: contactRow.email,
          status: contactRow.status,
          consentStatus: contactRow.consentStatus,
        },
      });

      return contactRow;
    };

    const created = this.entitlements
      ? await this.entitlements.runWithOrgLock(organizationId, createWithOutbox)
      : typeof this.prisma.$transaction === 'function'
        ? await this.prisma.$transaction(createWithOutbox)
        : await createWithOutbox(this.prisma);

    emitAutomationTrigger({
      organizationId,
      triggerType: 'CONTACT_CREATED',
      contactId: created.id,
      eventKey: `CONTACT_CREATED:${created.id}`,
    });

    return formatContactDetail(created);
  }

  async getContactById(organizationId, contactId) {
    const contact = await this.prisma.contact.findFirst({
      where: {
        id: contactId,
        organizationId,
        deletedAt: null,
      },
      select: CONTACT_DETAIL_SELECT,
    });

    if (!contact) {
      throw new NotFoundException('Contact not found.');
    }

    return formatContactDetail(contact);
  }

  async getContactActivity(organizationId, contactId, query = {}) {
    const contact = await this.prisma.contact.findFirst({
      where: { id: contactId, organizationId, deletedAt: null },
      select: { id: true, email: true, verificationStatus: true, verificationSubStatus: true, verifiedAt: true },
    });
    if (!contact) {
      throw new NotFoundException('Contact not found.');
    }

    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit || 20)));
    const skip = (page - 1) * limit;

    const where = { organizationId, contactId };
    if (query.eventType) where.eventType = query.eventType;

    const normalizedEmail = normalizeEmail(contact.email);

    const [items, total, optIns, formSubmissions, verificationRecord, suppressionRecord] =
      await Promise.all([
        this.prisma.campaignEvent.findMany({
          where,
          orderBy: [{ occurredAt: 'desc' }],
          skip,
          take: limit,
          select: {
            id: true,
            campaignId: true,
            eventType: true,
            bounceType: true,
            metadata: true,
            occurredAt: true,
            campaign: { select: { name: true } },
          },
        }),
        this.prisma.campaignEvent.count({ where }),
        this.prisma.doubleOptInToken.findMany({
          where: { organizationId, contactId },
          orderBy: [{ createdAt: 'desc' }],
          take: 15,
          select: {
            id: true,
            status: true,
            consentSource: true,
            confirmedAt: true,
            expiresAt: true,
            emailDispatched: true,
            createdAt: true,
          },
        }),
        this.prisma.formSubmission.findMany({
          where: { organizationId, contactId },
          orderBy: [{ submittedAt: 'desc' }],
          take: 15,
          select: {
            id: true,
            status: true,
            listAdded: true,
            verificationStatus: true,
            consentGranted: true,
            optInStatus: true,
            optInConfirmedAt: true,
            submittedAt: true,
            form: { select: { name: true, publicSlug: true } },
          },
        }),
        normalizedEmail
          ? this.prisma.emailVerification.findUnique({
              where: {
                organizationId_normalizedEmail: {
                  organizationId,
                  normalizedEmail,
                },
              },
              select: {
                status: true,
                subStatus: true,
                provider: true,
                verifiedAt: true,
                expiresAt: true,
              },
            })
          : Promise.resolve(null),
        normalizedEmail
          ? this.prisma.organizationSuppression.findUnique({
              where: {
                organizationId_normalizedEmail: {
                  organizationId,
                  normalizedEmail,
                },
              },
              select: {
                reason: true,
                source: true,
                createdAt: true,
              },
            })
          : Promise.resolve(null),
      ]);

    return {
      items: items.map((e) => ({
        id: e.id,
        campaignId: e.campaignId,
        campaignName: e.campaign?.name || 'Campaign',
        eventType: e.eventType,
        bounceType: e.bounceType,
        metadata: e.metadata,
        occurredAt: e.occurredAt,
      })),
      optInConfirmations: optIns,
      formSubmissions: formSubmissions.map((s) => ({
        ...s,
        formName: s.form?.name || s.form?.publicSlug || 'Signup Form',
        form: undefined,
      })),
      verificationRecord,
      suppressionRecord,
      pagination: {
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  async updateContact(organizationId, contactId, dto) {
    const existing = await this.prisma.contact.findFirst({
      where: {
        id: contactId,
        organizationId,
        deletedAt: null,
      },
      select: {
        id: true,
        email: true,
        status: true,
        consentStatus: true,
        consentSource: true,
        consentedAt: true,
        consentUpdatedAt: true,
        customFields: true,
      },
    });

    if (!existing) {
      throw new NotFoundException('Contact not found.');
    }

    const data = {};

    if (dto.email !== undefined) {
      const normalized = normalizeEmail(dto.email);
      if (normalized !== existing.email) {
        const duplicate = await this.prisma.contact.findFirst({
          where: {
            organizationId,
            activeEmail: normalized,
            deletedAt: null,
            NOT: { id: contactId },
          },
          select: { id: true },
        });
        if (duplicate) {
          throw new ConflictException(
            'Another contact with this email already exists in this organization.',
          );
        }
      }
      data.email = normalized;
      data.activeEmail = normalized;
    }

    for (const field of ['firstName', 'lastName', 'phone', 'company', 'jobTitle', 'country', 'state', 'city', 'timezone']) {
      if (dto[field] !== undefined) {
        data[field] = dto[field];
      }
    }

    if (dto.customFields !== undefined) {
      const definitions = await this._getCustomFieldDefinitions(organizationId);
      const merged =
        dto.customFields === null
          ? {}
          : {
              ...(existing.customFields && typeof existing.customFields === 'object'
                ? existing.customFields
                : {}),
              ...dto.customFields,
            };
      data.customFields = validateCustomFieldsAgainstDefinitions(merged, definitions, {
        enforceRequired: true,
      });
    }

    if (
      dto.status !== undefined ||
      dto.consentStatus !== undefined ||
      dto.consentSource !== undefined ||
      dto.consentedAt !== undefined
    ) {
      Object.assign(data, resolveConsentAndStatus({ existing, input: dto }));
    }

    const updatedFields = Object.keys(data);
    const runInTx =
      typeof this.prisma.$transaction === 'function'
        ? (fn) => this.prisma.$transaction(fn)
        : (fn) => fn(this.prisma);

    const updated = await runInTx(async (tx) => {
      const contactRow = await tx.contact.update({
        where: { id: existing.id },
        data,
        select: CONTACT_DETAIL_SELECT,
      });

      if (updatedFields.length > 0) {
        await recordOutboxWebhookEvent(tx, {
          organizationId,
          eventType: 'contact.updated',
          eventKey: `contact.updated:${contactRow.id}:${contactRow.updatedAt.toISOString()}`,
          data: {
            contactId: contactRow.id,
            updatedFields,
            status: contactRow.status,
            consentStatus: contactRow.consentStatus,
          },
        });
      }

      return contactRow;
    });

    if (updatedFields.length > 0) {
      emitAutomationTrigger({
        organizationId,
        triggerType: 'CONTACT_UPDATED',
        contactId: updated.id,
        updatedFields,
        eventKey: `CONTACT_UPDATED:${updated.id}:${updated.updatedAt.toISOString()}`,
      });
    }

    return formatContactDetail(updated);
  }

  async deleteContact(organizationId, contactId) {
    const existing = await this.prisma.contact.findFirst({
      where: {
        id: contactId,
        organizationId,
        deletedAt: null,
      },
      select: { id: true },
    });

    if (!existing) {
      throw new NotFoundException('Contact not found.');
    }

    // Clearing activeEmail frees UNIQUE(organization_id, active_email) for future re-creation.
    await this.prisma.contact.update({
      where: { id: existing.id },
      data: {
        deletedAt: new Date(),
        activeEmail: null,
      },
    });

    return {
      deleted: true,
      contactId: existing.id,
    };
  }

  async assignTagsToContact(organizationId, contactId, dto) {
    const tagIds = Array.from(
      new Set([
        ...(dto.tagId ? [dto.tagId] : []),
        ...(Array.isArray(dto.tagIds) ? dto.tagIds : []),
      ]),
    );

    const contact = await this.prisma.contact.findFirst({
      where: { id: contactId, organizationId, deletedAt: null },
      select: { id: true },
    });

    if (!contact) {
      throw new NotFoundException('Contact not found.');
    }

    const tags = await this.prisma.tag.findMany({
      where: {
        organizationId,
        id: { in: tagIds },
      },
      select: { id: true, name: true, color: true },
    });

    if (tags.length !== tagIds.length) {
      throw new NotFoundException('One or more tags were not found in this organization.');
    }

    const runInTx =
      typeof this.prisma.$transaction === 'function'
        ? (fn) => this.prisma.$transaction(fn)
        : (fn) => fn(this.prisma);

    await runInTx(async (tx) => {
      await tx.contactTag.createMany({
        data: tagIds.map((tagId) => ({
          organizationId,
          contactId: contact.id,
          tagId,
        })),
        skipDuplicates: true,
      });

      for (const tagId of tagIds) {
        await recordOutboxWebhookEvent(tx, {
          organizationId,
          eventType: 'contact.tag_added',
          eventKey: `contact.tag_added:${contact.id}:${tagId}`,
          data: { contactId: contact.id, tagId },
        });
      }
    });

    for (const tagId of tagIds) {
      emitAutomationTrigger({
        organizationId,
        triggerType: 'CONTACT_TAG_ADDED',
        contactId: contact.id,
        tagId,
        eventKey: `CONTACT_TAG_ADDED:${contact.id}:${tagId}`,
      });
    }

    return {
      contactId: contact.id,
      assignedTagIds: tagIds,
    };
  }

  async removeTagFromContact(organizationId, contactId, tagId) {
    const contact = await this.prisma.contact.findFirst({
      where: { id: contactId, organizationId, deletedAt: null },
      select: { id: true },
    });

    if (!contact) {
      throw new NotFoundException('Contact not found.');
    }

    const deleted = await this.prisma.contactTag.deleteMany({
      where: {
        organizationId,
        contactId: contact.id,
        tagId,
      },
    });

    if (deleted.count === 0) {
      throw new NotFoundException('Tag assignment not found.');
    }

    return {
      removed: true,
      contactId: contact.id,
      tagId,
    };
  }
}
