import path from 'path';
import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import { parse as parseCsvSync } from 'csv-parse/sync';
import ExcelJS from 'exceljs';
import { z } from 'zod';
import {
  isBinaryPdfOrLegacyOffice,
  sanitizeImportFilename,
} from '../imports/spreadsheet-parser.util';
import { normalizeEmail } from '../contacts/contacts.schemas';
import { MAX_BATCH_EMAILS } from './email-verifier.constants';

export const MAX_VERIFIER_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

export const ALLOWED_VERIFIER_EXTENSIONS = Object.freeze(['.xlsx', '.csv', '.tsv', '.txt']);

const ALLOWED_MIME_BY_EXT = Object.freeze({
  '.xlsx': [
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/octet-stream',
  ],
  '.csv': [
    'text/csv',
    'text/plain',
    'application/csv',
    'application/vnd.ms-excel',
    'application/octet-stream',
  ],
  '.tsv': [
    'text/tab-separated-values',
    'text/plain',
    'text/csv',
    'application/octet-stream',
  ],
  '.txt': [
    'text/plain',
    'text/csv',
    'application/octet-stream',
  ],
});

const BLOCKED_EXTENSIONS = Object.freeze([
  '.pdf',
  '.doc',
  '.docx',
  '.xls',
  '.xlsm',
  '.ppt',
  '.pptx',
  '.exe',
  '.bat',
  '.sh',
  '.zip',
  '.rar',
  '.svg',
  '.html',
  '.js',
]);

const XLSX_ZIP_SIGNATURE = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const EMAIL_SCHEMA = z.string().email();
const EMAIL_EXTRACT_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const EMAIL_HEADER_ALIASES = new Set([
  'email',
  'emails',
  'emailaddress',
  'email_address',
  'e-mail',
  'e_mail',
  'mail',
  'workemail',
  'work_email',
  'contactemail',
  'contact_email',
  'subscriberemail',
  'subscriber_email',
  'primaryemail',
  'primary_email',
  'business_email',
  'businessemail',
]);

function extractSafeCellText(rawValue) {
  if (rawValue === null || rawValue === undefined) return '';
  if (rawValue instanceof Date) {
    return Number.isNaN(rawValue.getTime()) ? '' : rawValue.toISOString().slice(0, 10);
  }
  if (typeof rawValue === 'object') {
    if ('result' in rawValue && rawValue.result !== undefined && rawValue.result !== null) {
      return extractSafeCellText(rawValue.result);
    }
    if ('richText' in rawValue && Array.isArray(rawValue.richText)) {
      return rawValue.richText.map((part) => part?.text || '').join('').trim();
    }
    if ('text' in rawValue && rawValue.text !== undefined) {
      return String(rawValue.text).trim();
    }
    if ('hyperlink' in rawValue && rawValue.hyperlink) {
      return String(rawValue.hyperlink).replace(/^mailto:/i, '').trim();
    }
    return '';
  }
  return String(rawValue).trim();
}

function looksLikeEmail(value) {
  const normalized = normalizeEmail(value);
  return Boolean(normalized && EMAIL_SCHEMA.safeParse(normalized).success);
}

function normalizeHeaderKey(header) {
  return String(header || '').trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
}

function detectEmailColumn(headers, rows) {
  if (!Array.isArray(headers) || headers.length === 0) return null;

  // 1. Exact alias match
  const aliasMatch = headers.find((h) => {
    const key = normalizeHeaderKey(h);
    return EMAIL_HEADER_ALIASES.has(key) || EMAIL_HEADER_ALIASES.has(key.replace(/_/g, ''));
  });
  if (aliasMatch) return aliasMatch;

  // 2. Partial header match containing "email" or "e-mail"
  const partialMatch = headers.find((h) => /e[-_ ]?mail/i.test(String(h || '')));
  if (partialMatch) return partialMatch;

  // 3. Heuristic scan of first 25 rows to pick column with highest valid-email count
  const sample = rows.slice(0, 25);
  let bestHeader = headers[0];
  let bestHits = 0;
  for (const h of headers) {
    let hits = 0;
    for (const row of sample) {
      if (looksLikeEmail(row[h])) hits += 1;
    }
    if (hits > bestHits) {
      bestHits = hits;
      bestHeader = h;
    }
  }
  return bestHits > 0 ? bestHeader : headers[0];
}

export function validateVerifierUploadFile(file) {
  if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length === 0) {
    throw new BadRequestException('Uploaded file is empty. Select a .xlsx, .csv, .tsv, or .txt file.');
  }

  if (file.buffer.length > MAX_VERIFIER_UPLOAD_BYTES) {
    throw new PayloadTooLargeException('Uploaded file exceeds the 10 MB maximum limit.');
  }

  const safeFilename = sanitizeImportFilename(file.originalname || 'emails.csv');
  const ext = path.extname(safeFilename).toLowerCase();

  if (BLOCKED_EXTENSIONS.includes(ext)) {
    throw new BadRequestException(
      'Unsupported file format. Upload a .xlsx, .csv, .tsv, or .txt file.',
    );
  }

  if (!ALLOWED_VERIFIER_EXTENSIONS.includes(ext)) {
    throw new BadRequestException(
      'Unsupported file extension. Allowed formats: .xlsx, .csv, .tsv, .txt.',
    );
  }

  if (isBinaryPdfOrLegacyOffice(file.buffer)) {
    throw new BadRequestException(
      'Unsupported or legacy binary file signature. For Excel files, save as .xlsx.',
    );
  }

  const normalizedMime = typeof file.mimetype === 'string' ? file.mimetype.trim().toLowerCase() : '';
  const allowedMimes = ALLOWED_MIME_BY_EXT[ext] || [];
  if (normalizedMime && allowedMimes.length > 0 && !allowedMimes.includes(normalizedMime)) {
    throw new BadRequestException(`Invalid MIME type (${normalizedMime}) for a ${ext} file.`);
  }

  if (ext === '.xlsx') {
    if (file.buffer.length < 4 || !file.buffer.subarray(0, 4).equals(XLSX_ZIP_SIGNATURE)) {
      throw new BadRequestException('Corrupted or invalid .xlsx workbook.');
    }
    return { format: 'xlsx', safeFilename, sizeBytes: file.buffer.length };
  }

  const sample = file.buffer.subarray(0, Math.min(4096, file.buffer.length));
  if (sample.includes(0x00)) {
    throw new BadRequestException(`Invalid binary content detected in ${ext} file.`);
  }

  return { format: ext.slice(1), safeFilename, sizeBytes: file.buffer.length };
}

function parseTableRecords(records) {
  if (!Array.isArray(records) || records.length === 0) {
    throw new BadRequestException('The uploaded file contains no rows.');
  }

  const firstRow = records[0].map((cell) => String(cell ?? '').trim());
  const firstRowHasEmail = firstRow.some((cell) => looksLikeEmail(cell));

  // Headerless file: treat row 1 as data and synthesize column names.
  if (firstRowHasEmail) {
    const colCount = Math.min(
      Math.max(...records.slice(0, 100).map((r) => r.length), firstRow.length),
      50,
    );
    const headers = Array.from({ length: colCount }, (_, i) => `Column ${i + 1}`);
    const rows = records.map((cells) => {
      const row = {};
      headers.forEach((h, i) => {
        row[h] = cells[i] !== undefined && cells[i] !== null ? String(cells[i]).trim() : '';
      });
      return row;
    });
    return { headers, rows, hasHeaderRow: false };
  }

  const rawHeaders = firstRow;
  const headers = [];
  const colIndexes = [];
  const seen = new Map();

  rawHeaders.forEach((raw, idx) => {
    if (!raw) return;
    const count = seen.get(raw) || 0;
    seen.set(raw, count + 1);
    const label = count === 0 ? raw : `${raw} (${count + 1})`;
    headers.push(label);
    colIndexes.push(idx);
  });

  if (headers.length === 0) {
    throw new BadRequestException('The uploaded file is missing column headers or email addresses.');
  }

  const dataRecords = records.slice(1);
  if (dataRecords.length === 0) {
    throw new BadRequestException('The uploaded file contains headers only and no email rows.');
  }

  const rows = [];
  for (const cells of dataRecords) {
    const row = {};
    let hasContent = false;
    headers.forEach((header, i) => {
      const colIdx = colIndexes[i];
      const val =
        cells[colIdx] !== undefined && cells[colIdx] !== null
          ? String(cells[colIdx]).trim()
          : '';
      row[header] = val;
      if (val.length > 0) hasContent = true;
    });
    if (hasContent) rows.push(row);
  }

  if (rows.length === 0) {
    throw new BadRequestException('The uploaded file contains no non-empty data rows.');
  }

  return { headers, rows, hasHeaderRow: true };
}

function parsePlainTextEmails(buffer) {
  const text = buffer.toString('utf8').replace(/^\uFEFF/, '');
  if (!text.trim()) {
    throw new BadRequestException('The uploaded text file is empty.');
  }

  const tokens = text
    .split(/[\r\n,;|\t]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (tokens.length === 0) {
    throw new BadRequestException('No email addresses were found in the text file.');
  }

  const rows = [];
  for (const token of tokens) {
    const embedded = token.match(EMAIL_EXTRACT_REGEX);
    if (embedded && embedded.length > 0) {
      for (const email of embedded) {
        rows.push({ Email: email.trim() });
      }
    } else {
      rows.push({ Email: token });
    }
  }

  return {
    headers: ['Email'],
    rows,
    hasHeaderRow: false,
  };
}

async function parseFileToTable(buffer, format) {
  if (format === 'txt') {
    return parsePlainTextEmails(buffer);
  }

  if (format === 'csv' || format === 'tsv') {
    const text = buffer.toString('utf8').replace(/^\uFEFF/, '');
    if (!text.trim()) {
      throw new BadRequestException(`The uploaded .${format} file contains no data.`);
    }

    let records;
    try {
      records = parseCsvSync(text, {
        bom: true,
        delimiter: format === 'tsv' ? '\t' : ',',
        skip_empty_lines: true,
        relax_column_count: true,
        trim: true,
        to_line: 50002,
      });
    } catch {
      throw new BadRequestException(`Malformed or unreadable .${format} file.`);
    }

    return parseTableRecords(records);
  }

  // XLSX via ExcelJS
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(buffer);
  } catch {
    throw new BadRequestException('Malformed or corrupted .xlsx workbook.');
  }

  const worksheet = workbook.worksheets[0];
  if (!worksheet) {
    throw new BadRequestException('The .xlsx workbook contains no worksheets.');
  }

  const maxRow = Math.min(worksheet.rowCount || 0, 50002);
  if (maxRow === 0) {
    throw new BadRequestException('The Excel worksheet is empty.');
  }

  const records = [];
  const maxCol = Math.min(worksheet.columnCount || 0, 50);
  if (maxCol === 0) {
    throw new BadRequestException('The Excel worksheet contains no columns.');
  }

  for (let r = 1; r <= maxRow; r += 1) {
    const row = worksheet.getRow(r);
    const cells = [];
    let hasValue = false;
    for (let c = 1; c <= maxCol; c += 1) {
      const val = extractSafeCellText(row.getCell(c).value);
      cells.push(val);
      if (val.length > 0) hasValue = true;
    }
    if (hasValue) records.push(cells);
  }

  return parseTableRecords(records);
}

export async function parseEmailsFromUploadedFile(file, requestedEmailColumn) {
  const meta = validateVerifierUploadFile(file);
  const table = await parseFileToTable(file.buffer, meta.format);
  const suggestedColumn = detectEmailColumn(table.headers, table.rows);

  let selectedColumn = suggestedColumn;
  if (typeof requestedEmailColumn === 'string' && requestedEmailColumn.trim()) {
    const wanted = requestedEmailColumn.trim();
    if (!table.headers.includes(wanted)) {
      throw new BadRequestException(
        `Selected column "${wanted}" was not found in the uploaded file.`,
      );
    }
    selectedColumn = wanted;
  }

  const seen = new Set();
  const uniqueEmails = [];
  let detectedEmailsCount = 0;
  let duplicateCount = 0;
  let invalidSyntaxCount = 0;

  for (const row of table.rows) {
    const rawCell = selectedColumn ? row[selectedColumn] : '';
    const trimmed = String(rawCell || '').trim();
    if (!trimmed) continue;

    // Support cells that accidentally contain multiple comma/semicolon-separated emails.
    const parts = /[,;]/.test(trimmed)
      ? trimmed.split(/[,;]+/).map((p) => p.trim()).filter(Boolean)
      : [trimmed];

    for (const part of parts) {
      const normalized = normalizeEmail(part);
      if (!normalized || !EMAIL_SCHEMA.safeParse(normalized).success) {
        invalidSyntaxCount += 1;
        continue;
      }
      detectedEmailsCount += 1;
      if (seen.has(normalized)) {
        duplicateCount += 1;
        continue;
      }
      seen.add(normalized);
      uniqueEmails.push(normalized);
    }
  }

  const cappedAtMax = uniqueEmails.length > MAX_BATCH_EMAILS;
  const emailsToQueue = cappedAtMax ? uniqueEmails.slice(0, MAX_BATCH_EMAILS) : uniqueEmails;

  return {
    filename: meta.safeFilename,
    format: meta.format,
    sizeBytes: meta.sizeBytes,
    headers: table.headers,
    hasHeaderRow: table.hasHeaderRow,
    suggestedColumn,
    selectedColumn,
    totalRows: table.rows.length,
    sampleRows: table.rows.slice(0, 5),
    detectedEmailsCount,
    uniqueEmailsCount: uniqueEmails.length,
    queuedEmailsCount: emailsToQueue.length,
    duplicateCount,
    invalidSyntaxCount,
    cappedAtMax,
    maxBatchEmails: MAX_BATCH_EMAILS,
    emails: emailsToQueue,
  };
}
