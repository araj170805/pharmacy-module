import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import multer from 'multer';
import { getEnv } from '../config/env.js';
import { ValidationError } from '../utils/errors.js';

function getUploadDir() {
  const env = getEnv();
  const dir = path.resolve(process.cwd(), env.UPLOAD_DIR);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, getUploadDir());
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const random = crypto.randomBytes(8).toString('hex');
    cb(null, `${Date.now()}-${random}${ext}`);
  },
});

const SPREADSHEET_EXTS = new Set(['.xlsx', '.xls', '.csv']);
const SPREADSHEET_MIMES = new Set([
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'text/csv',
  'application/csv',
  'text/plain',
]);

export function uploadSpreadsheet(req, res, next) {
  const env = getEnv();
  const uploader = multer({
    storage,
    limits: { fileSize: env.MAX_FILE_SIZE },
    fileFilter: (_r, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase();
      if (!SPREADSHEET_EXTS.has(ext) && !SPREADSHEET_MIMES.has(file.mimetype)) {
        return cb(new ValidationError('Only .xlsx, .xls, and .csv files are allowed'));
      }
      return cb(null, true);
    },
  }).single('file');

  uploader(req, res, next);
}

export function uploadPdf(req, res, next) {
  const env = getEnv();
  const uploader = multer({
    storage,
    limits: { fileSize: env.MAX_FILE_SIZE },
    fileFilter: (_r, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase();
      if (ext !== '.pdf' && file.mimetype !== 'application/pdf') {
        return cb(new ValidationError('Only .pdf files are allowed'));
      }
      return cb(null, true);
    },
  }).single('file');

  uploader(req, res, next);
}
