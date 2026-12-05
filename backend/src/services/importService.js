import fs from 'fs';
import ExcelJS from 'exceljs';
import csvParser from 'csv-parser';
import { Medicine, buildMedicineSignature } from '../models/Medicine.js';
import { MedicineBatch } from '../models/MedicineBatch.js';
import { ImportJob } from '../models/ImportJob.js';
import { IMPORT_JOB_TYPES, IMPORT_STATUS, TRANSACTION_TYPES } from '../constants/pharmacy.js';
import { ConflictError, NotFoundError, ValidationError } from '../utils/errors.js';
import { withTransaction } from './transactionService.js';
import { createBatchWithInitialStock } from './stockService.js';
import { recordAuditLog } from './auditLogService.js';
import { syncStockNotificationsForMedicines } from './notificationService.js';

export const TEMPLATE_COLUMNS = [
  { header: 'medicineName', key: 'medicineName', width: 24 },
  { header: 'genericName', key: 'genericName', width: 20 },
  { header: 'brandName', key: 'brandName', width: 18 },
  { header: 'category', key: 'category', width: 14 },
  { header: 'dosageForm', key: 'dosageForm', width: 14 },
  { header: 'strength', key: 'strength', width: 12 },
  { header: 'manufacturer', key: 'manufacturer', width: 20 },
  { header: 'packSize', key: 'packSize', width: 10 },
  { header: 'unit', key: 'unit', width: 12 },
  { header: 'barcode', key: 'barcode', width: 16 },
  { header: 'hsnCode', key: 'hsnCode', width: 12 },
  { header: 'gstRate', key: 'gstRate', width: 10 },
  { header: 'reorderLevel', key: 'reorderLevel', width: 12 },
  { header: 'batchNumber', key: 'batchNumber', width: 16 },
  { header: 'manufacturingDate', key: 'manufacturingDate', width: 16 },
  { header: 'expiryDate', key: 'expiryDate', width: 14 },
  { header: 'quantity', key: 'quantity', width: 10 },
  { header: 'purchasePrice', key: 'purchasePrice', width: 14 },
  { header: 'sellingPrice', key: 'sellingPrice', width: 14 },
  { header: 'mrp', key: 'mrp', width: 12 },
];

const HEADER_ALIASES = {
  medicinename: 'medicineName',
  'medicine name': 'medicineName',
  itemname: 'medicineName',
  'product name': 'medicineName',
  name: 'medicineName',
  genericname: 'genericName',
  'generic name': 'genericName',
  brandname: 'brandName',
  'brand name': 'brandName',
  brand: 'brandName',
  category: 'category',
  dosageform: 'dosageForm',
  'dosage form': 'dosageForm',
  form: 'dosageForm',
  strength: 'strength',
  manufacturer: 'manufacturer',
  mfg: 'manufacturer',
  company: 'manufacturer',
  packsize: 'packSize',
  'pack size': 'packSize',
  unit: 'unit',
  barcode: 'barcode',
  hsncode: 'hsnCode',
  'hsn code': 'hsnCode',
  hsn: 'hsnCode',
  gstrate: 'gstRate',
  'gst rate': 'gstRate',
  gst: 'gstRate',
  tax: 'gstRate',
  reorderlevel: 'reorderLevel',
  'reorder level': 'reorderLevel',
  batchnumber: 'batchNumber',
  'batch number': 'batchNumber',
  batch: 'batchNumber',
  batchno: 'batchNumber',
  manufacturingdate: 'manufacturingDate',
  'manufacturing date': 'manufacturingDate',
  mfgdate: 'manufacturingDate',
  expirydate: 'expiryDate',
  'expiry date': 'expiryDate',
  expdate: 'expiryDate',
  expiry: 'expiryDate',
  quantity: 'quantity',
  qty: 'quantity',
  stock: 'quantity',
  purchaseprice: 'purchasePrice',
  'purchase price': 'purchasePrice',
  costprice: 'purchasePrice',
  rate: 'purchasePrice',
  sellingprice: 'sellingPrice',
  'selling price': 'sellingPrice',
  saleprice: 'sellingPrice',
  mrp: 'mrp',
};

export async function generateImportTemplate(format = 'xlsx') {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Medicines Import Template');
  sheet.columns = TEMPLATE_COLUMNS;

  sheet.addRow({
    medicineName: 'Paracetamol 650',
    genericName: 'Paracetamol',
    brandName: 'Dolo 650',
    category: 'Analgesic',
    dosageForm: 'Tablet',
    strength: '650mg',
    manufacturer: 'Micro Labs',
    packSize: '15',
    unit: 'Tablet',
    barcode: '8901234567890',
    hsnCode: '30049099',
    gstRate: 12,
    reorderLevel: 50,
    batchNumber: 'BATCH-2026-A1',
    manufacturingDate: '2026-01-15',
    expiryDate: '2028-01-14',
    quantity: 150,
    purchasePrice: 1.8,
    sellingPrice: 2.5,
    mrp: 2.8,
  });

  if (format === 'csv') {
    const buffer = await workbook.csv.writeBuffer();
    return {
      buffer,
      contentType: 'text/csv',
      filename: 'pharmacy-import-template.csv',
    };
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return {
    buffer,
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    filename: 'pharmacy-import-template.xlsx',
  };
}

function normalizeHeader(h) {
  return String(h || '')
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ');
}

export function buildAutoColumnMapping(headers = []) {
  const mapping = {};
  for (const h of headers) {
    const clean = normalizeHeader(h);
    const compact = clean.replace(/\s+/g, '');
    mapping[h] = HEADER_ALIASES[clean] || HEADER_ALIASES[compact] || null;
  }
  return mapping;
}

function parseFlexibleDate(val) {
  if (!val) return null;
  if (val instanceof Date && !Number.isNaN(val.getTime())) return val;
  const s = String(val).trim();
  if (!s) return null;

  // Support MM/YYYY or MM/YY
  const mmyy = s.match(/^(\d{1,2})[/-](\d{2,4})$/);
  if (mmyy) {
    const month = parseInt(mmyy[1], 10);
    let year = parseInt(mmyy[2], 10);
    if (year < 100) year += 2000;
    if (month >= 1 && month <= 12) {
      return new Date(year, month, 0); // End of expiry month
    }
  }

  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) return parsed;
  return null;
}

export async function parseSpreadsheetFile(filePath, ext) {
  if (!fs.existsSync(filePath)) {
    throw new ValidationError('Uploaded file could not be located on disk');
  }
  const stat = fs.statSync(filePath);
  if (stat.size === 0) {
    throw new ValidationError('Uploaded file is empty');
  }

  if (ext === '.csv') {
    return new Promise((resolve, reject) => {
      const rows = [];
      let headers = [];
      fs.createReadStream(filePath)
        .pipe(csvParser())
        .on('headers', (h) => {
          headers = h;
        })
        .on('data', (row) => rows.push(row))
        .on('end', () => {
          if (rows.length === 0) {
            return reject(new ValidationError('CSV file contains no data rows'));
          }
          if (!headers.length && rows[0]) {
            headers = Object.keys(rows[0]);
          }
          return resolve({ headers, rawRows: rows });
        })
        .on('error', (err) => reject(new ValidationError(`Invalid CSV file: ${err.message}`)));
    });
  }

  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.readFile(filePath);
  } catch (err) {
    throw new ValidationError(`Corrupted or unreadable Excel file: ${err.message}`);
  }

  const sheet = workbook.worksheets[0];
  if (!sheet || sheet.rowCount < 2) {
    throw new ValidationError('Excel worksheet is empty or missing data rows');
  }

  const headerRow = sheet.getRow(1);
  const headers = [];
  headerRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
    headers[colNumber] = String(cell.value || '').trim();
  });

  const cleanHeaders = headers.filter(Boolean);
  if (cleanHeaders.length === 0) {
    throw new ValidationError('Excel file is missing column headers in the first row');
  }

  const rawRows = [];
  for (let r = 2; r <= sheet.rowCount; r += 1) {
    const row = sheet.getRow(r);
    if (!row || !row.hasValues) continue;
    const obj = {};
    let hasAnyValue = false;
    headers.forEach((h, colIdx) => {
      if (!h) return;
      let val = row.getCell(colIdx).value;
      if (val && typeof val === 'object' && val.text) val = val.text;
      if (val && typeof val === 'object' && val.result !== undefined) val = val.result;
      if (val !== null && val !== undefined && String(val).trim() !== '') {
        hasAnyValue = true;
      }
      obj[h] = val ?? '';
    });
    if (hasAnyValue) rawRows.push(obj);
  }

  if (rawRows.length === 0) {
    throw new ValidationError('Excel file contains no non-empty data rows');
  }

  return { headers: cleanHeaders, rawRows };
}

export async function validateMappedRows(clinicId, mappedRows) {
  const existingMeds = await Medicine.find({ clinicId }).lean();
  const medBySignature = new Map(existingMeds.map((m) => [m.normalizedSignature, m]));
  const existingBatches = await MedicineBatch.find({ clinicId })
    .select('medicineId batchNumber')
    .lean();
  const existingBatchKeys = new Set(
    existingBatches.map((b) => `${String(b.medicineId)}|${b.batchNumber}`)
  );

  const seenFileKeys = new Set();
  const validatedRows = [];
  let validCount = 0;
  let invalidCount = 0;
  let duplicateCount = 0;

  for (let idx = 0; idx < mappedRows.length; idx += 1) {
    const row = mappedRows[idx];
    const errors = [];

    const medicineName = String(row.medicineName || '').trim();
    const genericName = String(row.genericName || '').trim();
    const brandName = String(row.brandName || '').trim();
    const category = String(row.category || 'General').trim() || 'General';
    const dosageForm = String(row.dosageForm || 'Tablet').trim() || 'Tablet';
    const strength = String(row.strength || '').trim();
    const manufacturer = String(row.manufacturer || '').trim();
    const packSize = String(row.packSize || '10').trim() || '10';
    const unit = String(row.unit || 'Tablet').trim() || 'Tablet';
    const barcode = String(row.barcode || '').trim();
    const hsnCode = String(row.hsnCode || '').trim();
    const gstRate = row.gstRate !== '' && row.gstRate !== undefined ? Number(row.gstRate) : 12;
    const reorderLevel =
      row.reorderLevel !== '' && row.reorderLevel !== undefined ? Number(row.reorderLevel) : 20;
    const batchNumber = String(row.batchNumber || '')
      .trim()
      .toUpperCase();
    const quantity = Number(row.quantity);
    const purchasePrice = Number(row.purchasePrice);
    const sellingPrice = Number(row.sellingPrice);
    const mrp = row.mrp !== '' && row.mrp !== undefined ? Number(row.mrp) : sellingPrice;
    const mfgDate = parseFlexibleDate(row.manufacturingDate);
    const expDate = parseFlexibleDate(row.expiryDate);

    if (!medicineName) errors.push('Medicine name is required');
    if (!manufacturer) errors.push('Manufacturer is required');
    if (!batchNumber) errors.push('Batch number is required');
    if (!expDate) errors.push('Valid expiry date is required');
    if (row.manufacturingDate && !mfgDate) errors.push('Invalid manufacturing date');
    if (mfgDate && expDate && mfgDate >= expDate) {
      errors.push('Manufacturing date must be before expiry date');
    }
    if (!Number.isFinite(quantity) || quantity < 0 || !Number.isInteger(quantity)) {
      errors.push('Quantity must be a non-negative integer');
    }
    if (!Number.isFinite(purchasePrice) || purchasePrice < 0) {
      errors.push('Purchase price must be a non-negative number');
    }
    if (!Number.isFinite(sellingPrice) || sellingPrice < 0) {
      errors.push('Selling price must be a non-negative number');
    }
    if (!Number.isFinite(gstRate) || gstRate < 0 || gstRate > 100) {
      errors.push('GST rate must be between 0 and 100');
    }

    const signature = buildMedicineSignature({
      medicineName,
      dosageForm,
      strength,
      packSize,
      unit,
      brandName,
    });
    const fileBatchKey = `${signature}|${batchNumber}`;
    let isDuplicate = false;

    if (batchNumber && medicineName) {
      if (seenFileKeys.has(fileBatchKey)) {
        isDuplicate = true;
        errors.push(`Duplicate batch ${batchNumber} for ${medicineName} in uploaded file`);
      } else {
        seenFileKeys.add(fileBatchKey);
      }

      const matchedMed = medBySignature.get(signature);
      if (matchedMed && existingBatchKeys.has(`${String(matchedMed._id)}|${batchNumber}`)) {
        isDuplicate = true;
        errors.push(`Batch ${batchNumber} already exists in inventory for ${matchedMed.medicineName}`);
      }
    }

    const isValid = errors.length === 0;
    if (isDuplicate) duplicateCount += 1;
    if (isValid) validCount += 1;
    else invalidCount += 1;

    validatedRows.push({
      rowNumber: idx + 1,
      medicineName,
      genericName,
      brandName,
      category,
      dosageForm,
      strength,
      manufacturer,
      packSize,
      unit,
      barcode,
      hsnCode,
      gstRate: Number.isFinite(gstRate) ? gstRate : 12,
      reorderLevel: Number.isFinite(reorderLevel) ? reorderLevel : 20,
      batchNumber,
      manufacturingDate: mfgDate ? mfgDate.toISOString().slice(0, 10) : '',
      expiryDate: expDate ? expDate.toISOString().slice(0, 10) : '',
      quantity: Number.isFinite(quantity) ? quantity : 0,
      purchasePrice: Number.isFinite(purchasePrice) ? purchasePrice : 0,
      sellingPrice: Number.isFinite(sellingPrice) ? sellingPrice : 0,
      mrp: Number.isFinite(mrp) ? mrp : 0,
      confidence: row.confidence || 'HIGH',
      isValid,
      isDuplicate,
      errors,
    });
  }

  return {
    rows: validatedRows,
    validCount,
    invalidCount,
    duplicateCount,
  };
}

export async function createSpreadsheetImportJob(clinicId, actor, file, customMapping = null) {
  const ext = file.originalname.toLowerCase().endsWith('.csv') ? '.csv' : '.xlsx';
  const jobType = ext === '.csv' ? IMPORT_JOB_TYPES.CSV : IMPORT_JOB_TYPES.EXCEL;

  const { headers, rawRows } = await parseSpreadsheetFile(file.path, ext);
  const columnMapping = customMapping || buildAutoColumnMapping(headers);

  const mappedRows = rawRows.map((raw) => {
    const mapped = {};
    for (const [sourceCol, targetField] of Object.entries(columnMapping)) {
      if (targetField) {
        mapped[targetField] = raw[sourceCol];
      }
    }
    return mapped;
  });

  const validation = await validateMappedRows(clinicId, mappedRows);

  const job = await ImportJob.create({
    clinicId,
    jobType,
    fileName: file.originalname,
    fileMimeType: file.mimetype,
    fileSize: file.size,
    filePath: file.path,
    columnMapping,
    status: IMPORT_STATUS.VALIDATED,
    totalRows: validation.rows.length,
    validRows: validation.validCount,
    invalidRows: validation.invalidCount,
    duplicateRows: validation.duplicateCount,
    extractedRows: validation.rows,
    validationErrors: validation.rows
      .filter((r) => !r.isValid)
      .map((r) => ({ rowNumber: r.rowNumber, errors: r.errors })),
    uploadedBy: actor._id,
  });

  return job;
}

export async function updateImportJobRows(clinicId, jobId, updatedRows) {
  const job = await ImportJob.findOne({ _id: jobId, clinicId });
  if (!job) throw new NotFoundError('Import job not found');
  if (job.status === IMPORT_STATUS.COMPLETED) {
    throw new ConflictError('This import job has already been confirmed');
  }

  const normalizedInput = updatedRows.map((r) => (r?.data ? { ...r.data, skip: Boolean(r.skip) } : r));
  const activeRows = normalizedInput.filter((r) => !r?.skip);
  const validation = await validateMappedRows(clinicId, activeRows);
  job.extractedRows = validation.rows;
  job.totalRows = validation.rows.length;
  job.validRows = validation.validCount;
  job.invalidRows = validation.invalidCount;
  job.duplicateRows = validation.duplicateCount;
  job.validationErrors = validation.rows
    .filter((r) => !r.isValid)
    .map((r) => ({ rowNumber: r.rowNumber, errors: r.errors }));
  job.status = IMPORT_STATUS.VALIDATED;
  await job.save();

  return job;
}

export async function confirmImportJob(clinicId, actor, jobId, req) {
  const job = await ImportJob.findOne({ _id: jobId, clinicId });
  if (!job) throw new NotFoundError('Import job not found');
  if (job.status === IMPORT_STATUS.COMPLETED) {
    throw new ConflictError('Import job has already been confirmed');
  }

  const validation = await validateMappedRows(clinicId, job.extractedRows);
  if (validation.invalidCount > 0) {
    throw new ValidationError(
      `Import contains ${validation.invalidCount} invalid or duplicate row(s). Please correct or remove them before confirming.`,
      validation.rows.filter((r) => !r.isValid)
    );
  }
  if (validation.rows.length === 0) {
    throw new ValidationError('No rows available to import');
  }

  const summary = await withTransaction(async (session) => {
    let createdMedicines = 0;
    let createdBatches = 0;
    let totalUnitsImported = 0;
    const affectedMedicineIds = new Set();

    for (const row of validation.rows) {
      const signature = buildMedicineSignature(row);
      let medicine = await Medicine.findOne({ clinicId, normalizedSignature: signature }).session(
        session || null
      );

      if (!medicine) {
        const [newMed] = await Medicine.create(
          [
            {
              clinicId,
              medicineName: row.medicineName,
              genericName: row.genericName,
              brandName: row.brandName,
              category: row.category,
              dosageForm: row.dosageForm,
              strength: row.strength,
              manufacturer: row.manufacturer,
              packSize: row.packSize,
              unit: row.unit,
              barcode: row.barcode || undefined,
              hsnCode: row.hsnCode,
              gstRate: row.gstRate,
              reorderLevel: row.reorderLevel,
              normalizedSignature: signature,
              createdBy: actor._id,
              updatedBy: actor._id,
            },
          ],
          { session: session || undefined }
        );
        medicine = newMed;
        createdMedicines += 1;
      }

      const dupBatch = await MedicineBatch.findOne({
        clinicId,
        medicineId: medicine._id,
        batchNumber: row.batchNumber,
      }).session(session || null);
      if (dupBatch) {
        throw new ConflictError(
          `Batch ${row.batchNumber} already exists for ${medicine.medicineName}`
        );
      }

      await createBatchWithInitialStock({
        clinicId,
        medicineId: medicine._id,
        batchNumber: row.batchNumber,
        manufacturingDate: row.manufacturingDate || null,
        expiryDate: row.expiryDate,
        quantityReceived: row.quantity,
        purchasePrice: row.purchasePrice,
        sellingPrice: row.sellingPrice,
        mrp: row.mrp || row.sellingPrice,
        gstRate: row.gstRate,
        transactionType: TRANSACTION_TYPES.OPENING_STOCK,
        referenceType: `${job.jobType}_IMPORT`,
        referenceId: job._id,
        referenceNumber: job.fileName,
        description: `Imported via ${job.jobType} (${job.fileName}): ${row.quantity} units`,
        performedBy: actor._id,
        session,
      });

      createdBatches += 1;
      totalUnitsImported += row.quantity;
      affectedMedicineIds.add(String(medicine._id));
    }

    job.status = IMPORT_STATUS.COMPLETED;
    job.importedCount = createdBatches;
    job.failedCount = 0;
    job.confirmedBy = actor._id;
    job.confirmedAt = new Date();
    job.summary = { createdMedicines, createdBatches, totalUnitsImported };
    await job.save({ session: session || undefined });

    await recordAuditLog(
      {
        clinicId,
        user: actor,
        action: 'IMPORT_CONFIRM',
        module: 'IMPORTS',
        entityType: 'ImportJob',
        entityId: job._id,
        description: `Confirmed ${job.jobType} import "${job.fileName}": ${createdBatches} batches, ${totalUnitsImported} units`,
        newData: job.summary,
        req,
      },
      session
    );

    return { ...job.summary, affectedMedicineIds: Array.from(affectedMedicineIds) };
  });

  if (summary?.affectedMedicineIds?.length) {
    await syncStockNotificationsForMedicines(clinicId, summary.affectedMedicineIds);
  }

  return {
    ...job.toObject(),
    job,
    summary,
  };
}
