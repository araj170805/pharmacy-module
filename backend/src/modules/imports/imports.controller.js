import { ImportJob } from '../../models/ImportJob.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { buildPaginatedResponse, parsePagination } from '../../utils/pagination.js';
import { NotFoundError, ValidationError } from '../../utils/errors.js';
import * as importService from '../../services/importService.js';
import * as pdfExtractionService from '../../services/pdfExtractionService.js';

export const downloadTemplate = asyncHandler(async (req, res) => {
  const format = req.query.format === 'csv' ? 'csv' : 'xlsx';
  const file = await importService.generateImportTemplate(format);
  res.setHeader('Content-Type', file.contentType);
  res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
  res.send(Buffer.from(file.buffer));
});

export const uploadSpreadsheet = asyncHandler(async (req, res) => {
  if (!req.file) throw new ValidationError('Spreadsheet file (.xlsx or .csv) is required');
  let mapping = null;
  if (req.body?.columnMapping) {
    try {
      mapping = JSON.parse(req.body.columnMapping);
    } catch {
      mapping = null;
    }
  }
  const job = await importService.createSpreadsheetImportJob(
    req.clinicId,
    req.user,
    req.file,
    mapping
  );
  res.status(201).json({ success: true, data: job });
});

export const uploadPdf = asyncHandler(async (req, res) => {
  if (!req.file) throw new ValidationError('PDF file is required');
  const job = await pdfExtractionService.extractPdfImportJob(req.clinicId, req.user, req.file);
  res.status(201).json({ success: true, data: job });
});

export const listImportJobs = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = { clinicId: req.clinicId };
  if (req.query.jobType) filter.jobType = req.query.jobType;

  const [items, total] = await Promise.all([
    ImportJob.find(filter)
      .select('-extractedRows')
      .populate('uploadedBy', 'name email')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    ImportJob.countDocuments(filter),
  ]);

  res.json({ success: true, data: buildPaginatedResponse(items, total, { page, limit }) });
});

export const getImportJob = asyncHandler(async (req, res) => {
  const job = await ImportJob.findOne({ _id: req.params.id, clinicId: req.clinicId })
    .populate('uploadedBy', 'name email')
    .lean();
  if (!job) throw new NotFoundError('Import job not found');
  res.json({ success: true, data: job });
});

export const updateImportRows = asyncHandler(async (req, res) => {
  if (!Array.isArray(req.body?.rows)) {
    throw new ValidationError('rows array is required');
  }
  const job = await importService.updateImportJobRows(
    req.clinicId,
    req.params.id,
    req.body.rows
  );
  res.json({ success: true, data: job });
});

export const confirmImport = asyncHandler(async (req, res) => {
  const result = await importService.confirmImportJob(
    req.clinicId,
    req.user,
    req.params.id,
    req
  );
  res.json({ success: true, data: result });
});
