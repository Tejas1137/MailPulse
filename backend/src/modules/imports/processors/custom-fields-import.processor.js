import {
  DEFAULT_BATCH_SIZE,
  MAX_STORED_ERRORS_PER_JOB,
} from '../imports.constants';

const KEY_REGEX = /^[a-z][a-z0-9_]{0,63}$/;
const VALID_TYPES = new Set(['TEXT', 'NUMBER', 'DATE', 'BOOLEAN', 'DROPDOWN']);

function parseBool(raw) {
  const lower = String(raw || '').trim().toLowerCase();
  return ['true', '1', 'yes', 'y'].includes(lower);
}

function parseOptions(raw) {
  if (!raw || String(raw).trim() === '') return [];
  const sep = String(raw).includes('|') ? '|' : ',';
  return Array.from(
    new Set(
      String(raw)
        .split(sep)
        .map((s) => s.trim())
        .filter((s) => s.length > 0 && s.length <= 100),
    ),
  ).slice(0, 100);
}

function extractFieldRow(values, mapping) {
  const get = (field) => {
    const col = mapping?.[field];
    if (!col) return '';
    return values[col] !== undefined && values[col] !== null ? String(values[col]).trim() : '';
  };

  const name = get('name');
  const key = get('key').toLowerCase();
  const fieldType = get('fieldType').toUpperCase();
  const isRequired = parseBool(get('isRequired'));
  const options = parseOptions(get('options'));

  return { name, key, fieldType, isRequired, options };
}

function validateFieldDef(def) {
  if (!def.name || def.name.length > 100) {
    return { ok: false, errorCode: 'INVALID_NAME', message: 'Field name is required (max 100 chars).' };
  }
  if (!def.key || !KEY_REGEX.test(def.key)) {
    return {
      ok: false,
      errorCode: 'INVALID_KEY',
      message: 'Key must start with a lowercase letter and use only lowercase letters, numbers, and underscores.',
    };
  }
  if (!VALID_TYPES.has(def.fieldType)) {
    return {
      ok: false,
      errorCode: 'INVALID_FIELD_TYPE',
      message: `Unsupported fieldType "${def.fieldType}". Use TEXT, NUMBER, DATE, BOOLEAN, or DROPDOWN.`,
    };
  }
  if (def.fieldType === 'DROPDOWN' && def.options.length === 0) {
    return {
      ok: false,
      errorCode: 'MISSING_OPTIONS',
      message: 'DROPDOWN fields must specify at least one option (pipe or comma separated).',
    };
  }
  return { ok: true, data: def };
}

export async function validateCustomFieldsImport(prisma, organizationId, rows, mapping) {
  const existing = await prisma.customFieldDefinition.findMany({
    where: { organizationId },
    select: { key: true },
  });
  const existingKeys = new Set(existing.map((e) => e.key));
  const seenKeys = new Set();

  let validRows = 0;
  let invalidRows = 0;
  let duplicateInFile = 0;
  let existingMatches = 0;
  const sampleErrors = [];

  for (const row of rows) {
    const def = extractFieldRow(row.values, mapping);
    const check = validateFieldDef(def);
    if (!check.ok) {
      invalidRows += 1;
      if (sampleErrors.length < 25) {
        sampleErrors.push({
          rowNumber: row.rowNumber,
          email: def.key || null,
          errorCode: check.errorCode,
          message: check.message,
        });
      }
      continue;
    }

    if (seenKeys.has(def.key)) {
      duplicateInFile += 1;
      continue;
    }
    seenKeys.add(def.key);

    if (existingKeys.has(def.key)) {
      existingMatches += 1;
    }
    validRows += 1;
  }

  return {
    totalRows: rows.length,
    validRows,
    invalidRows,
    duplicateInFile,
    existingMatches,
    newFieldsEstimate: Math.max(0, validRows - existingMatches),
    sampleErrors,
  };
}

export async function processCustomFieldsImport({ prisma, job, rows, isCancelled }) {
  const organizationId = job.organizationId;
  const mapping = job.columnMapping || {};
  const config = job.config || {};
  const batchSize = Math.min(Math.max(Number(config.batchSize) || DEFAULT_BATCH_SIZE, 10), 500);

  const existing = await prisma.customFieldDefinition.findMany({
    where: { organizationId },
    select: { key: true },
  });
  const existingKeys = new Set(existing.map((e) => e.key));
  const seenKeys = new Set();

  await prisma.importError.deleteMany({
    where: { organizationId, importJobId: job.id },
  });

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

  const recordError = (rowNumber, key, errorCode, message, rawData) => {
    if (storedErrors >= MAX_STORED_ERRORS_PER_JOB) return;
    storedErrors += 1;
    pendingErrors.push({
      organizationId,
      importJobId: job.id,
      rowNumber,
      email: key ? String(key).slice(0, 255) : null,
      errorCode,
      message: String(message).slice(0, 500),
      rawData: rawData || null,
    });
  };

  for (let i = 0; i < rows.length; i += batchSize) {
    if (await isCancelled()) {
      await flushErrors();
      return { cancelled: true, counters };
    }

    const batch = rows.slice(i, i + batchSize);
    for (const row of batch) {
      counters.processedRows += 1;
      const def = extractFieldRow(row.values, mapping);
      const check = validateFieldDef(def);
      if (!check.ok) {
        counters.invalidRows += 1;
        counters.failedRows += 1;
        recordError(row.rowNumber, def.key, check.errorCode, check.message, row.values);
        continue;
      }

      if (seenKeys.has(def.key)) {
        counters.duplicateCount += 1;
        counters.skippedRows += 1;
        continue;
      }
      seenKeys.add(def.key);
      counters.validRows += 1;

      if (existingKeys.has(def.key)) {
        counters.duplicateCount += 1;
        counters.skippedRows += 1;
        recordError(
          row.rowNumber,
          def.key,
          'DUPLICATE_KEY',
          `Custom field key "${def.key}" already exists and was skipped.`,
          row.values,
        );
        continue;
      }

      try {
        await prisma.customFieldDefinition.create({
          data: {
            organizationId,
            name: def.name,
            key: def.key,
            fieldType: def.fieldType,
            options: def.fieldType === 'DROPDOWN' ? def.options : null,
            isRequired: def.isRequired,
          },
        });
        existingKeys.add(def.key);
        counters.createdCount += 1;
        counters.successfulRows += 1;
      } catch (err) {
        counters.failedRows += 1;
        recordError(
          row.rowNumber,
          def.key,
          err?.code === 'P2002' ? 'DUPLICATE_KEY' : 'DB_ERROR',
          err?.code === 'P2002'
            ? `Custom field key "${def.key}" already exists.`
            : 'Failed to create custom field definition.',
          row.values,
        );
      }
    }

    await flushErrors();
    await prisma.importJob.update({
      where: { id: job.id },
      data: { ...counters },
    });
  }

  return { cancelled: false, counters };
}
