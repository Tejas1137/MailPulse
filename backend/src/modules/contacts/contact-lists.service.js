import { Dependencies, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { emitAutomationTrigger } from '../automations/automation-events.bus';
import { recordOutboxWebhookEvent } from '../developer/webhook-outbox.util';
import { EmailVerificationPolicyService } from '../email-verifier/email-verification-policy.service';

const CONTACT_LIST_SELECT = Object.freeze({
  id: true,
  organizationId: true,
  name: true,
  description: true,
  createdAt: true,
  updatedAt: true,
  _count: {
    select: {
      members: {
        where: {
          contact: { deletedAt: null },
        },
      },
    },
  },
});

function formatList(row) {
  if (!row) return row;
  const { _count, ...base } = row;
  return {
    ...base,
    contactCount: _count?.members ?? 0,
  };
}

@Injectable()
@Dependencies(PrismaService, EmailVerificationPolicyService)
export class ContactListsService {
  constructor(prismaService, verificationPolicyService) {
    this.prisma = prismaService;
    this.verificationPolicy = verificationPolicyService;
  }

  async listContactLists(organizationId, query = {}) {
    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const where = {
      organizationId,
      deletedAt: null,
    };

    if (query.search) {
      where.name = { contains: query.search.trim() };
    }

    const [rows, total] = await Promise.all([
      this.prisma.contactList.findMany({
        where,
        select: CONTACT_LIST_SELECT,
        orderBy: [{ createdAt: 'desc' }],
        skip,
        take: limit,
      }),
      this.prisma.contactList.count({ where }),
    ]);

    return {
      items: rows.map(formatList),
      pagination: {
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  async createContactList(organizationId, dto) {
    const created = await this.prisma.contactList.create({
      data: {
        organizationId,
        name: dto.name,
        description: dto.description ?? null,
      },
      select: CONTACT_LIST_SELECT,
    });

    return formatList(created);
  }

  async getContactListById(organizationId, listId) {
    const list = await this.prisma.contactList.findFirst({
      where: {
        id: listId,
        organizationId,
        deletedAt: null,
      },
      select: CONTACT_LIST_SELECT,
    });

    if (!list) {
      throw new NotFoundException('Contact list not found.');
    }

    return formatList(list);
  }

  async updateContactList(organizationId, listId, dto) {
    const existing = await this.prisma.contactList.findFirst({
      where: {
        id: listId,
        organizationId,
        deletedAt: null,
      },
      select: { id: true },
    });

    if (!existing) {
      throw new NotFoundException('Contact list not found.');
    }

    const data = {};
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.description !== undefined) data.description = dto.description;

    const updated = await this.prisma.contactList.update({
      where: { id: existing.id },
      data,
      select: CONTACT_LIST_SELECT,
    });

    return formatList(updated);
  }

  async deleteContactList(organizationId, listId) {
    const existing = await this.prisma.contactList.findFirst({
      where: {
        id: listId,
        organizationId,
        deletedAt: null,
      },
      select: { id: true },
    });

    if (!existing) {
      throw new NotFoundException('Contact list not found.');
    }

    await this.prisma.contactList.update({
      where: { id: existing.id },
      data: { deletedAt: new Date() },
    });

    return {
      deleted: true,
      listId: existing.id,
    };
  }

  async assignContactsToList(organizationId, listId, dto) {
    const contactIds = Array.from(
      new Set([
        ...(dto.contactId ? [dto.contactId] : []),
        ...(Array.isArray(dto.contactIds) ? dto.contactIds : []),
      ]),
    );

    const list = await this.prisma.contactList.findFirst({
      where: { id: listId, organizationId, deletedAt: null },
      select: { id: true },
    });

    if (!list) {
      throw new NotFoundException('Contact list not found.');
    }

    const contacts = await this.prisma.contact.findMany({
      where: {
        organizationId,
        deletedAt: null,
        id: { in: contactIds },
      },
      select: { id: true, email: true },
    });

    if (contacts.length !== contactIds.length) {
      throw new NotFoundException('One or more contacts were not found in this organization.');
    }

    // Mandatory Audience Verification Gate: blocks unverified, expired, invalid,
    // unknown, spamtrap, abuse, do-not-mail, disposable, and role-based addresses.
    const evaluation = await this.verificationPolicy.assertAllEmailsEligible(
      this.prisma,
      organizationId,
      contacts.map((c) => c.email),
    );

    const runInTx =
      typeof this.prisma.$transaction === 'function'
        ? (fn) => this.prisma.$transaction(fn)
        : (fn) => fn(this.prisma);

    await runInTx(async (tx) => {
      await tx.contactListMember.createMany({
        data: contactIds.map((contactId) => ({
          organizationId,
          contactId,
          contactListId: list.id,
        })),
        skipDuplicates: true,
      });

      for (const contactId of contactIds) {
        await recordOutboxWebhookEvent(tx, {
          organizationId,
          eventType: 'contact.added_to_list',
          eventKey: `contact.added_to_list:${contactId}:${list.id}`,
          data: { contactId, listId: list.id },
        });
      }
    });

    for (const contactId of contactIds) {
      emitAutomationTrigger({
        organizationId,
        triggerType: 'CONTACT_ADDED_TO_LIST',
        contactId,
        listId: list.id,
        eventKey: `CONTACT_ADDED_TO_LIST:${contactId}:${list.id}`,
      });
    }

    return {
      listId: list.id,
      assignedContactIds: contactIds,
      catchAllEmails: evaluation.catchAllEmails,
      warnings: evaluation.warnings,
    };
  }

  async removeContactFromList(organizationId, listId, contactId) {
    const list = await this.prisma.contactList.findFirst({
      where: { id: listId, organizationId, deletedAt: null },
      select: { id: true },
    });

    if (!list) {
      throw new NotFoundException('Contact list not found.');
    }

    const deleted = await this.prisma.contactListMember.deleteMany({
      where: {
        organizationId,
        contactListId: list.id,
        contactId,
      },
    });

    if (deleted.count === 0) {
      throw new NotFoundException('Contact membership not found in this list.');
    }

    return {
      removed: true,
      listId: list.id,
      contactId,
    };
  }
}
