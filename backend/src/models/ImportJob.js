import mongoose from 'mongoose';
import { IMPORT_JOB_TYPES, IMPORT_STATUS } from '../constants/pharmacy.js';

const importJobSchema = new mongoose.Schema(
  {
    clinicId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Clinic',
      required: true,
      index: true,
    },
    jobType: {
      type: String,
      enum: Object.values(IMPORT_JOB_TYPES),
      required: true,
    },
    fileName: { type: String, required: true },
    fileMimeType: { type: String, required: true },
    fileSize: { type: Number, required: true },
    filePath: { type: String, default: '' },
    columnMapping: { type: mongoose.Schema.Types.Mixed, default: {} },
    status: {
      type: String,
      enum: Object.values(IMPORT_STATUS),
      default: IMPORT_STATUS.UPLOADED,
      index: true,
    },
    totalRows: { type: Number, default: 0 },
    validRows: { type: Number, default: 0 },
    invalidRows: { type: Number, default: 0 },
    duplicateRows: { type: Number, default: 0 },
    importedCount: { type: Number, default: 0 },
    failedCount: { type: Number, default: 0 },
    extractionMethod: { type: String, default: '' },
    extractedRows: { type: [mongoose.Schema.Types.Mixed], default: [] },
    validationErrors: { type: [mongoose.Schema.Types.Mixed], default: [] },
    summary: { type: mongoose.Schema.Types.Mixed, default: {} },
    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    confirmedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    confirmedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

importJobSchema.index({ clinicId: 1, createdAt: -1 });

export const ImportJob = mongoose.model('ImportJob', importJobSchema);
