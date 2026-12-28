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
const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;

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

export async function validateTagAssignmentsImport(
  prisma,
  organizationId,
  rows,
  mapping,
  config = {},
  verificationPolicy = defaultVerificationPolicy,
) {
  const emailCol = mapping?.email;
  if (!emailCol) {
    throw new BadRequestException('You must map the email column.');
  }

  let targetTag = null;
  if (!config?.createTagsFromFile) {
    if (!config?.tagId) {
      throw new BadRequestException(
        'Select an existing tagId or enable createTagsFromFile.',
      );
    }
    targetTag = await prisma.tag.findFirst({
      where: { id: config.tagId, organizationId },
      select: { id: true, name: true },
    });
    if (!targetTag) {
      throw new NotFoundException('Selected tag not found in this organization.');
    }
  } else if (!mapping?.tagName) {
    throw new BadRequestException(
      'You must map the tagName column when creating tags from the file.',
    );
  }

  const seenPairs = new Set();
  const validEmails = new Set();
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

    const tagName = config?.createTagsFromFile
      ? String(row.values[mapping.tagName] || '').trim()
      : targetTag.name;

    if (!tagName || tagName.length > 60) {
      invalidRows += 1;
      if (sampleErrors.length < 25) {
        sampleErrors.push({
          rowNumber: row.rowNumber,
          email,
          errorCode: 'INVALID_TAG_NAME',
          message: 'Tag name is missing or exceeds 60 characters.',
        });
      }
      continue;
    }

    const pairKey = `${email}::${tagName.toLowerCase()}`;
    if (seenPairs.has(pairKey)) {
      duplicateInFile += 1;
      continue;
    }
    seenPairs.add(pairKey);
    validEmails.add(email);
    syntaxValidEntries.push({ rowNumber: row.rowNumber, email });
  }

  const emailList = Array.from(validEmails);
  const verificationSummary = emptyVerificationSummary();
  const approvedSet = new Set();
  const rejectedMap = new Map();

  for (let i = 0; i < emailList.length; i += 500) {
    const slice = emailList.slice(i, i + 500);
    const evaluation = await verificationPolicy.evaluateEmailsForContactList(
      prisma,
      organizationId,
      slice,
    );
    mergeVerificationSummary(
      verificationSummary,
      verificationPolicy.summarizeDecisions(evaluation),
    );
    for (const a of evaluation.approved) approvedSet.add(a.email);
    for (const r of evaluation.rejected) rejectedMap.set(r.email, r);
  }

  let validRows = 0;
  for (const entry of syntaxValidEntries) {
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
    } else {
      validRows += 1;
    }
  }

  const approvedEmails = Array.from(approvedSet);
  let matchedEmails = 0;
  for (let i = 0; i < approvedEmails.length; i += 500) {
    const slice = approvedEmails.slice(i, i + 500);
    matchedEmails += await prisma.contact.count({
      where: { organizationId, deletedAt: null, activeEmail: { in: slice } },
    });
  }

  return {
    targetTagName: targetTag?.name || null,
    totalRows: rows.length,
    validRows,
    invalidRows,
    duplicateInFile,
    matchedContacts: matchedEmails,
    unmatchedContacts: Math.max(0, approvedEmails.length - matchedEmails),
    verificationSummary,
    sampleErrors,
  };
}

export async function processTagAssignmentsImport({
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
  const tagNameCol = mapping.tagName;
  const tagColorCol = mapping.tagColor;
  const batchSize = Math.min(Math.max(Number(config.batchSize) || DEFAULT_BATCH_SIZE, 10), 500);

  let fixedTag = null;
  if (!config.createTagsFromFile) {
    fixedTag = await prisma.tag.findFirst({
      where: { id: config.tagId, organizationId },
      select: { id: true, name: true },
    });
    if (!fixedTag) {
      throw new NotFoundException('Target tag no longer exists in this organization.');
    }
  }

  const existingTags = await prisma.tag.findMany({
    where: { organizationId },
    select: { id: true, name: true },
  });
  const tagByNameLower = new Map(existingTags.map((t) => [t.name.toLowerCase(), t]));

  await prisma.importError.deleteMany({
    where: { organizationId, importJobId: job.id },
  });

  const seenPairs = new Set();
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
    const items = [];

    for (const row of batch) {
      counters.processedRows += 1;
      const email = normalizeEmail(row.values[emailCol] || '');
      if (!email || !emailValidator.safeParse(email).success) {
        counters.invalidRows += 1;
        counters.failedRows += 1;
        recordError(row.rowNumber, email, 'INVALID_EMAIL', 'Invalid or missing email.', row.values);
        continue;
      }

      const tagName = config.createTagsFromFile
        ? String(row.values[tagNameCol] || '').trim()
        : fixedTag.name;
      if (!tagName || tagName.length > 60) {
        counters.invalidRows += 1;
        counters.failedRows += 1;
        recordError(row.rowNumber, email, 'INVALID_TAG_NAME', 'Tag name invalid.', row.values);
        continue;
      }

      const rawColor = tagColorCol ? String(row.values[tagColorCol] || '').trim() : '';
      const color = HEX_COLOR_REGEX.test(rawColor) ? rawColor : '#4F46E5';

      const pairKey = `${email}::${tagName.toLowerCase()}`;
      if (seenPairs.has(pairKey)) {
        counters.duplicateCount += 1;
        counters.skippedRows += 1;
        continue;
      }
      seenPairs.add(pairKey);
      items.push({ rowNumber: row.rowNumber, email, tagName, color, raw: row.values });
    }

    if (items.length > 0) {
      const emails = Array.from(new Set(items.map((x) => x.email)));

      // Mandatory server-side verification gate: tag assignments only target verified contacts.
      const evaluation = await verificationPolicy.evaluateEmailsForContactList(
        prisma,
        organizationId,
        emails,
      );
      mergeVerificationSummary(
        verificationSummary,
        verificationPolicy.summarizeDecisions(evaluation),
      );
      const rejectedByEmail = new Map(evaluation.rejected.map((r) => [r.email, r]));

      const foundContacts = await prisma.contact.findMany({
        where: { organizationId, deletedAt: null, activeEmail: { in: emails } },
        select: { id: true, activeEmail: true },
      });
      const contactByEmail = new Map(foundContacts.map((c) => [c.activeEmail, c]));

      const assignmentsToInsert = [];
      for (const item of items) {
        const rej = rejectedByEmail.get(item.email);
        if (rej) {
          counters.invalidRows += 1;
          counters.failedRows += 1;
          counters.skippedRows += 1;
          recordError(item.rowNumber, item.email, rej.code, rej.reason, item.raw);
          continue;
        }

        counters.validRows += 1;
        const contact = contactByEmail.get(item.email);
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

        let tag = fixedTag || tagByNameLower.get(item.tagName.toLowerCase());
        if (!tag && config.createTagsFromFile) {
          try {
            tag = await prisma.tag.create({
              data: { organizationId, name: item.tagName, color: item.color },
              select: { id: true, name: true },
            });
            counters.createdCount += 1;
          } catch {
            tag = await prisma.tag.findFirst({
              where: { organizationId, name: item.tagName },
              select: { id: true, name: true },
            });
          }
          if (tag) tagByNameLower.set(tag.name.toLowerCase(), tag);
        }

        if (!tag) {
          counters.skippedRows += 1;
          continue;
        }

        assignmentsToInsert.push({
          organizationId,
          contactId: contact.id,
          tagId: tag.id,
        });
      }

      if (assignmentsToInsert.length > 0) {
        const res = await prisma.contactTag.createMany({
          data: assignmentsToInsert,
          skipDuplicates: true,
        });
        const inserted = res?.count ?? 0;
        counters.successfulRows += inserted;
        counters.duplicateCount += Math.max(0, assignmentsToInsert.length - inserted);
        counters.skippedRows += Math.max(0, assignmentsToInsert.length - inserted);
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
