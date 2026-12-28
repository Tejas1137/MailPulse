import path from 'path';
import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import { parse as parseCsvSync } from 'csv-parse/sync';
import ExcelJS from 'exceljs';
import {
  ALLOWED_CSV_MIME_TYPES,
  ALLOWED_IMPORT_EXTENSIONS,
  ALLOWED_XLSX_MIME_TYPES,
  BLOCKED_IMPORT_EXTENSIONS,
  HEADER_ALIASES,
  MAX_IMPORT_COLUMNS,
  MAX_IMPORT_FILE_SIZE_BYTES,
  MAX_IMPORT_ROWS,
  SAMPLE_TEMPLATES,
} from './imports.constants';

const FORMULA_PREFIX_REGEX = /^[=+\-@\t\r]/;
const XLSX_ZIP_SIGNATURE = Buffer.from([0x50, 0x4b, 0x03, 0x04]);

export function sanitizeImportFilename(originalFilename) {
  if (typeof originalFilename !== 'string') return 'import.csv';
  const base = originalFilename.replace(/\\/g, '/').split('/').pop() || 'import.csv';
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]+/g, '_')
    .trim()
    .slice(0, 255);
  return cleaned || 'import.csv';
}

/**
 * Neutralizes spreadsheet formula injection for exported CSV values.
 */
export function escapeCsvCell(value) {
  if (value === null || value === undefined) return '';
  let str = String(value);
  if (FORMULA_PREFIX_REGEX.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Safely unwraps ExcelJS cell values without evaluating formulas.
 */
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
      return String(rawValue.hyperlink).trim();
    }
    return '';
  }
  return String(rawValue).trim();
}

export function isBinaryPdfOrLegacyOffice(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) return false;
  // PDF: %PDF
  if (buffer.subarray(0, 4).toString('ascii') === '%PDF') return true;
  // OLE2 legacy DOC/XLS: D0 CF 11 E0
  if (
    buffer[0] === 0xd0 &&
    buffer[1] === 0xcf &&
    buffer[2] === 0x11 &&
    buffer[3] === 0xe0
  ) {
    return true;
  }
  // ELF / PE executable signatures
  if (buffer[0] === 0x7f && buffer.subarray(1, 4).toString('ascii') === 'ELF') return true;
  if (buffer[0] === 0x4d && buffer[1] === 0x5a) return true;
  return false;
}

export function validateImportFile({ buffer, originalFilename, mimeType }) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new BadRequestException('Uploaded file is empty.');
  }

  if (buffer.length > MAX_IMPORT_FILE_SIZE_BYTES) {
    throw new PayloadTooLargeException('Uploaded file exceeds the 10 MB maximum limit.');
  }

  const safeName = sanitizeImportFilename(originalFilename);
  const ext = path.extname(safeName).toLowerCase();

  if (BLOCKED_IMPORT_EXTENSIONS.includes(ext)) {
    throw new BadRequestException(
      'Unsupported file format. Only .csv and .xlsx files are allowed.',
    );
  }

  if (!ALLOWED_IMPORT_EXTENSIONS.includes(ext)) {
    throw new BadRequestException(
      'Unsupported file extension. Upload a .csv or .xlsx file.',
    );
  }

  if (isBinaryPdfOrLegacyOffice(buffer)) {
    throw new BadRequestException(
      'Invalid or unsupported file signature. Only CSV and XLSX spreadsheets are permitted.',
    );
  }

  const normalizedMime = typeof mimeType === 'string' ? mimeType.trim().toLowerCase() : '';

  if (ext === '.xlsx') {
    if (normalizedMime && !ALLOWED_XLSX_MIME_TYPES.includes(normalizedMime)) {
      throw new BadRequestException('Invalid MIME type for an .xlsx spreadsheet.');
    }
    if (buffer.length < 4 || !buffer.subarray(0, 4).equals(XLSX_ZIP_SIGNATURE)) {
      throw new BadRequestException('Corrupted or invalid .xlsx file signature.');
    }
    return {
      format: 'xlsx',
      safeFilename: safeName,
      normalizedMime:
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      sizeBytes: buffer.length,
    };
  }

  // .csv validation: reject NUL bytes and disallowed MIME types
  if (normalizedMime && !ALLOWED_CSV_MIME_TYPES.includes(normalizedMime)) {
    throw new BadRequestException('Invalid MIME type for a .csv file.');
  }
  const sample = buffer.subarray(0, Math.min(4096, buffer.length));
  if (sample.includes(0x00)) {
    throw new BadRequestException('Invalid binary content detected in .csv file.');
  }

  return {
    format: 'csv',
    safeFilename: safeName,
    normalizedMime: 'text/csv',
    sizeBytes: buffer.length,
  };
}

/**
 * Parses CSV or XLSX buffer into `{ headers: string[], rows: Array<Record<string, string>> }`.
 * Strictly enforces MAX_IMPORT_ROWS and MAX_IMPORT_COLUMNS.
 */
export async function parseSpreadsheetBuffer(buffer, format) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new BadRequestException('Import file content is empty.');
  }

  if (format === 'csv') {
    const text = buffer.toString('utf8').replace(/^\uFEFF/, '');
    if (text.trim().length === 0) {
      throw new BadRequestException('The CSV file contains no data.');
    }

    let records;
    try {
      records = parseCsvSync(text, {
        bom: true,
        skip_empty_lines: true,
        relax_column_count: true,
        trim: true,
        to_line: MAX_IMPORT_ROWS + 2,
      });
    } catch {
      throw new BadRequestException('Malformed or unreadable CSV file.');
    }

    if (!Array.isArray(records) || records.length === 0) {
      throw new BadRequestException('The CSV file contains no rows.');
    }

    const rawHeaders = records[0].map((h) => String(h || '').trim());
    const headers = rawHeaders.filter((h) => h.length > 0);
    if (headers.length === 0) {
      throw new BadRequestException('The CSV file is missing column headers.');
    }
    if (headers.length > MAX_IMPORT_COLUMNS) {
      throw new BadRequestException(
        `File exceeds maximum allowed column count (${MAX_IMPORT_COLUMNS}).`,
      );
    }

    const dataRows = records.slice(1);
    if (dataRows.length === 0) {
      throw new BadRequestException('The CSV file contains headers only and no data rows.');
    }
    if (dataRows.length > MAX_IMPORT_ROWS) {
      throw new BadRequestException(
        `File exceeds maximum allowed row count (${MAX_IMPORT_ROWS.toLocaleString()}).`,
      );
    }

    const rows = dataRows.map((cells, idx) => {
      const obj = {};
      rawHeaders.forEach((header, colIdx) => {
        if (!header) return;
        obj[header] = cells[colIdx] !== undefined ? String(cells[colIdx]).trim() : '';
      });
      return {
        rowNumber: idx + 2,
        values: obj,
      };
    });

    return { headers, rows };
  }

  // XLSX parsing via ExcelJS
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

  const rawHeaders = [];
  const headerRow = worksheet.getRow(1);
  const colCount = Math.min(headerRow.cellCount || 0, MAX_IMPORT_COLUMNS + 5);
  for (let col = 1; col <= colCount; col += 1) {
    rawHeaders.push(extractSafeCellText(headerRow.getCell(col).value));
  }

  const headers = rawHeaders.filter((h) => h.length > 0);
  if (headers.length === 0) {
    throw new BadRequestException('The Excel worksheet is missing column headers in row 1.');
  }
  if (headers.length > MAX_IMPORT_COLUMNS) {
    throw new BadRequestException(
      `File exceeds maximum allowed column count (${MAX_IMPORT_COLUMNS}).`,
    );
  }

  const rows = [];
  const maxRowIndex = worksheet.rowCount;
  if (maxRowIndex - 1 > MAX_IMPORT_ROWS) {
    throw new BadRequestException(
      `File exceeds maximum allowed row count (${MAX_IMPORT_ROWS.toLocaleString()}).`,
    );
  }

  for (let r = 2; r <= maxRowIndex; r += 1) {
    const row = worksheet.getRow(r);
    const values = {};
    let hasContent = false;
    for (let col = 1; col <= rawHeaders.length; col += 1) {
      const header = rawHeaders[col - 1];
      if (!header) continue;
      const cellVal = extractSafeCellText(row.getCell(col).value);
      values[header] = cellVal;
      if (cellVal.length > 0) hasContent = true;
    }
    if (hasContent) {
      rows.push({ rowNumber: r, values });
      if (rows.length > MAX_IMPORT_ROWS) {
        throw new BadRequestException(
          `File exceeds maximum allowed row count (${MAX_IMPORT_ROWS.toLocaleString()}).`,
        );
      }
    }
  }

  if (rows.length === 0) {
    throw new BadRequestException('The Excel worksheet contains headers only and no data rows.');
  }

  return { headers, rows };
}

export function suggestColumnMapping(headers, targetFields) {
  const normalizedHeaders = headers.map((h) => ({
    raw: h,
    norm: h.toLowerCase().replace(/[^a-z0-9_]/g, ''),
    compact: h.toLowerCase().replace(/[^a-z0-9]/g, ''),
  }));

  const mapping = {};
  for (const field of targetFields) {
    const aliases = HEADER_ALIASES[field] || [field.toLowerCase()];
    const match = normalizedHeaders.find(
      (h) =>
        aliases.includes(h.norm) ||
        aliases.includes(h.compact) ||
        h.norm === field.toLowerCase(),
    );
    mapping[field] = match ? match.raw : null;
  }
  return mapping;
}

export function buildCsvFromErrors(errors = []) {
  const headers = ['rowNumber', 'email', 'errorCode', 'message', 'rawData'];
  const lines = [headers.join(',')];
  for (const err of errors) {
    lines.push(
      [
        escapeCsvCell(err.rowNumber),
        escapeCsvCell(err.email || ''),
        escapeCsvCell(err.errorCode || ''),
        escapeCsvCell(err.message || ''),
        escapeCsvCell(err.rawData ? JSON.stringify(err.rawData) : ''),
      ].join(','),
    );
  }
  return `\uFEFF${lines.join('\r\n')}`;
}

export async function buildSampleTemplateBuffer(type, format = 'csv') {
  const tpl = SAMPLE_TEMPLATES[type];
  if (!tpl) {
    throw new BadRequestException('Unknown import template type.');
  }

  if (format === 'xlsx') {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Sample');
    sheet.addRow(tpl.headers);
    sheet.getRow(1).font = { bold: true };
    for (const row of tpl.rows) {
      sheet.addRow(row);
    }
    const arrayBuffer = await workbook.xlsx.writeBuffer();
    return {
      buffer: Buffer.from(arrayBuffer),
      filename: `${tpl.filename}.xlsx`,
      contentType:
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    };
  }

  const lines = [tpl.headers.map(escapeCsvCell).join(',')];
  for (const row of tpl.rows) {
    lines.push(row.map(escapeCsvCell).join(','));
  }
  return {
    buffer: Buffer.from(`\uFEFF${lines.join('\r\n')}`, 'utf8'),
    filename: `${tpl.filename}.csv`,
    contentType: 'text/csv; charset=utf-8',
  };
}
