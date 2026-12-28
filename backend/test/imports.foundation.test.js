'use strict';

const assert = require('assert');
const { BadRequestException, PayloadTooLargeException } = require('@nestjs/common');
const ExcelJS = require('exceljs');
const {
  buildCsvFromErrors,
  buildSampleTemplateBuffer,
  escapeCsvCell,
  parseSpreadsheetBuffer,
  suggestColumnMapping,
  validateImportFile,
} = require('../dist/modules/imports/spreadsheet-parser.util');
const {
  validateContactRow,
} = require('../dist/modules/imports/processors/contacts-import.processor');
const {
  getRequiredPermissionForImportType,
} = require('../dist/modules/imports/imports.constants');

async function makeXlsxBuffer(headers, rows) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Sheet1');
  ws.addRow(headers);
  for (const r of rows) ws.addRow(r);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

async function run() {
  // 1. Formula injection neutralization
  assert.strictEqual(escapeCsvCell('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  assert.strictEqual(escapeCsvCell('+1-555-0100'), "'+1-555-0100");
  assert.strictEqual(escapeCsvCell('@evil'), "'@evil");
  assert.strictEqual(escapeCsvCell('safe value'), 'safe value');

  // 2. File validation: valid CSV/XLSX, reject PDF, DOC, empty, oversized
  const csvBuf = Buffer.from('email,firstName\nalice@example.com,Alice\n', 'utf8');
  const csvMeta = validateImportFile({
    buffer: csvBuf,
    originalFilename: 'contacts.csv',
    mimeType: 'text/csv',
  });
  assert.strictEqual(csvMeta.format, 'csv');

  const xlsxBuf = await makeXlsxBuffer(['email', 'firstName'], [['bob@example.com', 'Bob']]);
  const xlsxMeta = validateImportFile({
    buffer: xlsxBuf,
    originalFilename: 'contacts.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  assert.strictEqual(xlsxMeta.format, 'xlsx');

  assert.throws(
    () => validateImportFile({ buffer: Buffer.alloc(0), originalFilename: 'empty.csv', mimeType: 'text/csv' }),
    BadRequestException,
  );
  assert.throws(
    () => validateImportFile({ buffer: Buffer.from('%PDF-1.4 fake'), originalFilename: 'bad.pdf', mimeType: 'application/pdf' }),
    BadRequestException,
  );
  assert.throws(
    () => validateImportFile({ buffer: Buffer.from('%PDF-1.4 fake'), originalFilename: 'spoof.csv', mimeType: 'text/csv' }),
    BadRequestException,
  );
  assert.throws(
    () => validateImportFile({ buffer: Buffer.from('not zip bytes'), originalFilename: 'broken.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    BadRequestException,
  );
  assert.throws(
    () => validateImportFile({ buffer: Buffer.alloc(10 * 1024 * 1024 + 5, 65), originalFilename: 'huge.csv', mimeType: 'text/csv' }),
    PayloadTooLargeException,
  );

  // 3. Parse CSV & XLSX cleanly
  const parsedCsv = await parseSpreadsheetBuffer(csvBuf, 'csv');
  assert.deepStrictEqual(parsedCsv.headers, ['email', 'firstName']);
  assert.strictEqual(parsedCsv.rows.length, 1);
  assert.strictEqual(parsedCsv.rows[0].values.email, 'alice@example.com');

  const parsedXlsx = await parseSpreadsheetBuffer(xlsxBuf, 'xlsx');
  assert.deepStrictEqual(parsedXlsx.headers, ['email', 'firstName']);
  assert.strictEqual(parsedXlsx.rows.length, 1);
  assert.strictEqual(parsedXlsx.rows[0].values.email, 'bob@example.com');

  // 4. Headers-only CSV rejected
  await assert.rejects(
    () => parseSpreadsheetBuffer(Buffer.from('email,firstName\n', 'utf8'), 'csv'),
    BadRequestException,
  );

  // 5. Auto column mapping suggestions
  const suggested = suggestColumnMapping(['Email Address', 'First Name', 'Company Name'], [
    'email',
    'firstName',
    'lastName',
    'company',
  ]);
  assert.strictEqual(suggested.email, 'Email Address');
  assert.strictEqual(suggested.firstName, 'First Name');
  assert.strictEqual(suggested.lastName, null);
  assert.strictEqual(suggested.company, 'Company Name');

  // 6. Consent protection: defaults UNKNOWN; GRANTED requires consentSource
  const defaultOk = validateContactRow(
    { email: 'a@example.com', customFields: {} },
    { defaultConsentStatus: 'UNKNOWN' },
    [],
  );
  assert.strictEqual(defaultOk.ok, true);
  assert.strictEqual(defaultOk.data.consentStatus, 'UNKNOWN');

  const grantedNoSource = validateContactRow(
    { email: 'a@example.com', consentStatus: 'GRANTED', customFields: {} },
    {},
    [],
  );
  assert.strictEqual(grantedNoSource.ok, false);
  assert.strictEqual(grantedNoSource.errorCode, 'MISSING_CONSENT_SOURCE');

  // 7. Permission mapping per import type
  assert.strictEqual(getRequiredPermissionForImportType('CONTACTS'), 'contacts.import');
  assert.strictEqual(getRequiredPermissionForImportType('LIST_MEMBERS'), 'contact_lists.manage');
  assert.strictEqual(getRequiredPermissionForImportType('TAG_ASSIGNMENTS'), 'tags.manage');
  assert.strictEqual(getRequiredPermissionForImportType('CUSTOM_FIELDS'), 'custom_fields.manage');

  // 8. Sample templates (CSV & XLSX) & error CSV report escape formulas
  const sampleCsv = await buildSampleTemplateBuffer('CONTACTS', 'csv');
  assert(sampleCsv.buffer.toString('utf8').includes('alex.rivera@example.com'));
  const sampleXlsx = await buildSampleTemplateBuffer('CUSTOM_FIELDS', 'xlsx');
  assert(sampleXlsx.buffer.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04])));

  const errCsv = buildCsvFromErrors([
    { rowNumber: 2, email: '=cmd()', errorCode: 'INVALID_EMAIL', message: 'Bad', rawData: { email: '=cmd()' } },
  ]);
  assert(errCsv.includes("'=cmd()"));

  console.log('IMPORTS_FOUNDATION_TESTS_PASSED (8/8)');
}

run().catch((err) => {
  console.error('IMPORTS_FOUNDATION_TEST_FAILED:', err.message || err);
  process.exit(1);
});
