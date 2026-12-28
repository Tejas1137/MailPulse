import { z } from 'zod';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import {
  DEFAULT_BATCH_SIZE,
  MAX_STORED_ERRORS_PER_JOB,
} from '../imports.constants';
import { normalizeEmail } from '../../contacts/contacts.schemas';
import { EmailVerificationPolicyService } from '../../email-verifier/email-verification-policy.service';

const defaultVerificationPolicy = new EmailVerificationPolicyService(null);
const emailValidator = z.string().email();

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

export async function validateListMembersImport(
  prisma,
  organizationId,
  rows,
  mapping,
  config = {},
  verificationPolicy = defaultVerificationPolicy,
) {
  if (!config?.listId) {
    throw new BadRequestException('A target listId is required for list member imports.');
  }

  const list = await prisma.contactList.findFirst({
    where: { id: config.listId, organizationId, deletedAt: null },
    select: { id: true, name: true },
  });
  if (!list) {
    throw new NotFoundException('Selected contact list not found in this organization.');
  }

  const emailCol = mapping?.email;
  if (!emailCol) {
    throw new BadRequestException('You must map the email column.');
  }

  const seen = new Set();
  const syntaxValidEntries = [];
  let invalidRows = 0;
  let duplicateInFile = 0;
  const sampleErrors = [];

  for (const row of rows) {
    const email = normalizeEmail(row.values[emailCol] || '');
    if (!email || !emailValidator.safeParse(email).success) {
      invalidRows += 1;
      if (sampleErrors.length < 25) {
        sampleErrors.push({
          rowNumber: row.rowNumber,
          email: email || null,
          errorCode: 'INVALID_EMAIL',
          message: 'Invalid or missing email address.',
        });
      }
      continue;
    }
    if (seen.has(email)) {
      duplicateInFile += 1;
      continue;
    }
    seen.add(email);
    syntaxValidEntries.push({ rowNumber: row.rowNumber, email });
  }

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

  let matchedContacts = 0;
  for (let i = 0; i < approvedEmails.length; i += 500) {
    const slice = approvedEmails.slice(i, i + 500);
    matchedContacts += await prisma.contact.count({
      where: { organizationId, deletedAt: null, activeEmail: { in: slice } },
    });
  }

  return {
    targetListName: list.name,
    totalRows: rows.length,
    validRows: approvedEmails.length,
    invalidRows,
    duplicateInFile,
    matchedContacts,
    unmatchedContacts: Math.max(0, approvedEmails.length - matchedContacts),
    verificationSummary,
    sampleErrors,
  };
}

export async function processListMembersImport({
  prisma,
  job,
  rows,
  isCancelled,
  verificationPolicy = defaultVerificationPolicy,
}) {
  const organizationId = job.organizationId;
  const mapping = job.columnMapping || {};
  const config = job.config || {};
  const emailCol = mapping.email;
  const batchSize = Math.min(Math.max(Number(config.batchSize) || DEFAULT_BATCH_SIZE, 10), 500);

  const list = await prisma.contactList.findFirst({
    where: { id: config.listId, organizationId, deletedAt: null },
    select: { id: true },
  });
  if (!list) {
    throw new NotFoundException('Target contact list no longer exists in this organization.');
  }

  await prisma.importError.deleteMany({
    where: { organizationId, importJobId: job.id },
  });

  const seen = new Set();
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
    const validItems = [];

    for (const row of batch) {
      counters.processedRows += 1;
      const email = normalizeEmail(row.values[emailCol] || '');
      if (!email || !emailValidator.safeParse(email).success) {
        counters.invalidRows += 1;
        counters.failedRows += 1;
        recordError(row.rowNumber, email, 'INVALID_EMAIL', 'Invalid or missing email.', row.values);
        continue;
      }
      if (seen.has(email)) {
        counters.duplicateCount += 1;
        counters.skippedRows += 1;
        continue;
      }
      seen.add(email);
      validItems.push({ rowNumber: row.rowNumber, email, raw: row.values });
    }

    if (validItems.length > 0) {
      const emails = validItems.map((x) => x.email);
      const evaluation = await verificationPolicy.evaluateEmailsForContactList(
        prisma,
        organizationId,
        emails,
      );
      mergeVerificationSummary(
        verificationSummary,
        verificationPolicy.summarizeDecisions(evaluation),
      );
      const approvedByEmail = new Map(evaluation.approved.map((a) => [a.email, a]));
      const rejectedByEmail = new Map(evaluation.rejected.map((r) => [r.email, r]));

      const foundContacts = await prisma.contact.findMany({
        where: { organizationId, deletedAt: null, activeEmail: { in: emails } },
        select: { id: true, activeEmail: true },
      });
      const contactByEmail = new Map(foundContacts.map((c) => [c.activeEmail, c]));

      const membershipsToInsert = [];
      for (const item of validItems) {
        // Mandatory Audience Verification Gate: NEVER insert unverified/rejected emails.
        const rejectedDecision = rejectedByEmail.get(item.email);
        if (rejectedDecision) {
          counters.invalidRows += 1;
          counters.failedRows += 1;
          counters.skippedRows += 1;
          recordError(
            item.rowNumber,
            item.email,
            rejectedDecision.code || 'EMAIL_VERIFICATION_REQUIRED',
            rejectedDecision.reason,
            item.raw,
          );
          continue;
        }

        counters.validRows += 1;
        const verif = approvedByEmail.get(item.email);
        let contact = contactByEmail.get(item.email);
        if (!contact && config.createMissingContacts === true) {
          try {
            const created = await prisma.contact.create({
              data: {
                organizationId,
                email: item.email,
                activeEmail: item.email,
                status: 'PENDING',
                consentStatus: 'UNKNOWN',
                consentSource: null,
                verificationStatus: verif?.status || null,
                verificationSubStatus: verif?.subStatus || null,
                verifiedAt: verif ? new Date() : null,
              },
              select: { id: true, activeEmail: true },
            });
            contact = created;
            counters.createdCount += 1;
          } catch {
            contact = await prisma.contact.findFirst({
              where: { organizationId, deletedAt: null, activeEmail: item.email },
              select: { id: true, activeEmail: true },
            });
          }
        }

        if (!contact) {
          counters.skippedRows += 1;
          recordError(
            item.rowNumber,
            item.email,
            'CONTACT_NOT_FOUND',
            'No matching active contact found in this organization.',
            item.raw,
          );
          continue;
        }

        membershipsToInsert.push({
          organizationId,
          contactId: contact.id,
          contactListId: list.id,
        });
      }

      if (membershipsToInsert.length > 0) {
        const res = await prisma.contactListMember.createMany({
          data: membershipsToInsert,
          skipDuplicates: true,
        });
        const inserted = res?.count ?? 0;
        counters.successfulRows += inserted;
        counters.duplicateCount += Math.max(0, membershipsToInsert.length - inserted);
        counters.skippedRows += Math.max(0, membershipsToInsert.length - inserted);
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
