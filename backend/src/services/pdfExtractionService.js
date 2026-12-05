import fs from 'fs';
import pdfParse from 'pdf-parse/lib/pdf-parse.js';
import Tesseract from 'tesseract.js';
import { ImportJob } from '../models/ImportJob.js';
import { IMPORT_JOB_TYPES, IMPORT_STATUS } from '../constants/pharmacy.js';
import { ValidationError } from '../utils/errors.js';
import { validateMappedRows } from './importService.js';

export function parseInvoiceLinesToRows(rawText) {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 3);

  const extracted = [];

  for (const line of lines) {
    // Skip obvious headers/totals
    if (/^(invoice|date|gstin|total|subtotal|grand\s+total|tax|page\s+\d|sl\.?\s*no|sr\.?\s*no)/i.test(line)) {
      continue;
    }

    // Look for lines containing a batch-like token and/or expiry date and numbers
    const expMatch = line.match(
      /\b(\d{4}-\d{2}-\d{2}|\d{2}[/-]\d{4}|\d{2}[/-]\d{2})\b/
    );
    const batchMatch = line.match(/\b([A-Z]{1,4}[-]?\d{2,}[A-Z0-9-]*)\b/);
    const numbers = [...line.matchAll(/\b(\d+(?:\.\d{1,2})?)\b/g)].map((m) => Number(m[1]));

    // Require at least a batch or expiry or 2+ numbers to consider it a medicine line
    if (!expMatch && !batchMatch && numbers.length < 2) {
      continue;
    }

    // Extract medicine name from leading words before batch/expiry/numbers
    let medicineName = line;
    if (batchMatch) {
      medicineName = line.slice(0, batchMatch.index).trim();
    } else if (expMatch) {
      medicineName = line.slice(0, expMatch.index).trim();
    }
    medicineName = medicineName.replace(/^\d+[.)\s]+/, '').replace(/[-|]+$/, '').trim();

    if (!medicineName || medicineName.length < 2) {
      continue;
    }

    const strengthMatch = medicineName.match(/(\d+\s*(?:mg|ml|mcg|g|%))/i);
    let expiryDate = expMatch ? expMatch[1] : '';
    const mmyyyy = expiryDate.match(/^(\d{1,2})[/-](\d{4})$/);
    if (mmyyyy) {
      const yr = Number(mmyyyy[2]);
      const mo = Number(mmyyyy[1]);
      const lastDay = new Date(yr, mo, 0).getDate();
      expiryDate = `${yr}-${String(mo).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    }
    const batchNumber = batchMatch ? batchMatch[1].toUpperCase() : '';

    // Filter out numbers that belong to strength or date parts
    const cleanNums = numbers.filter((n) => n > 0 && n < 1000000);
    const quantity = cleanNums.length >= 1 ? Math.round(cleanNums[0]) : 0;
    const purchasePrice = cleanNums.length >= 2 ? cleanNums[1] : 0;
    const sellingPrice = cleanNums.length >= 3 ? cleanNums[2] : purchasePrice;

    const missingFields = [];
    if (!batchNumber) missingFields.push('batchNumber');
    if (!expiryDate) missingFields.push('expiryDate');
    if (!quantity) missingFields.push('quantity');
    if (!purchasePrice) missingFields.push('purchasePrice');

    const confidence =
      missingFields.length === 0 ? 'HIGH' : missingFields.length <= 2 ? 'MEDIUM' : 'LOW';

    extracted.push({
      medicineName,
      genericName: '',
      brandName: '',
      category: 'General',
      dosageForm: 'Tablet',
      strength: strengthMatch ? strengthMatch[1] : '',
      manufacturer: 'Unknown - Verify',
      packSize: '10',
      unit: 'Tablet',
      batchNumber,
      expiryDate,
      quantity,
      purchasePrice,
      sellingPrice,
      mrp: sellingPrice,
      confidence,
      missingFields,
    });
  }

  return extracted;
}

export const parseMedicineLinesFromText = parseInvoiceLinesToRows;

export async function extractPdfImportJob(clinicId, actor, file) {
  if (!fs.existsSync(file.path)) {
    throw new ValidationError('Uploaded PDF file not found');
  }
  const buffer = fs.readFileSync(file.path);
  if (buffer.length === 0) {
    throw new ValidationError('Uploaded PDF file is empty');
  }

  let rawText = '';
  let extractionMethod = 'PDF_TEXT';

  try {
    const parsed = await pdfParse(buffer);
    rawText = (parsed.text || '').trim();
  } catch (err) {
    throw new ValidationError(`Unreadable or corrupted PDF file: ${err.message}`);
  }

  // OCR fallback if PDF contains no selectable text (scanned PDF)
  if (rawText.length < 20) {
    extractionMethod = 'OCR_FALLBACK';
    try {
      const ocrResult = await Tesseract.recognize(buffer, 'eng');
      rawText = (ocrResult?.data?.text || '').trim();
    } catch {
      rawText = '';
    }
  }

  const parsedRows = parseInvoiceLinesToRows(rawText);
  const validation = await validateMappedRows(clinicId, parsedRows);

  const job = await ImportJob.create({
    clinicId,
    jobType: IMPORT_JOB_TYPES.PDF,
    fileName: file.originalname,
    fileMimeType: file.mimetype,
    fileSize: file.size,
    filePath: file.path,
    status: IMPORT_STATUS.PARSED,
    extractionMethod,
    totalRows: validation.rows.length,
    validRows: validation.validCount,
    invalidRows: validation.invalidCount,
    duplicateRows: validation.duplicateCount,
    extractedRows: validation.rows,
    validationErrors: validation.rows
      .filter((r) => !r.isValid)
      .map((r) => ({ rowNumber: r.rowNumber, errors: r.errors })),
    summary: {
      rawTextPreview: rawText.slice(0, 2000),
      extractionMethod,
      lowConfidenceRows: validation.rows.filter((r) => r.confidence !== 'HIGH').length,
      needsManualVerification:
        validation.rows.length === 0 || validation.invalidCount > 0 || extractionMethod === 'OCR_FALLBACK',
    },
    uploadedBy: actor._id,
  });

  return job;
}
