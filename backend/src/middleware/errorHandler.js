import multer from 'multer';
import logger from '../config/logger.js';
import { AppError } from '../utils/errors.js';

function isDatabaseConnectivityError(err) {
  const causes = [err, err?.cause, err?.reason].filter(Boolean);
  return causes.some((cause) => {
    const name = cause.name || '';
    const message = cause.message || '';
    return (
      ['MongoServerSelectionError', 'MongoNetworkError', 'MongoNetworkTimeoutError'].includes(name) ||
      ['ETIMEDOUT', 'ECONNREFUSED', 'ECONNRESET'].includes(cause.code) ||
      /Mongo(?:ServerSelection|Network|NetworkTimeout)Error|connect\s+ETIMEDOUT|server selection timed out/i.test(
        message
      )
    );
  });
}

export function notFoundHandler(req, res, next) {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404, 'ROUTE_NOT_FOUND'));
}

export function errorHandler(err, req, res, _next) {
  let statusCode = err.statusCode || 500;
  let code = err.code || 'INTERNAL_ERROR';
  let message = err.message || 'An unexpected error occurred';
  let details = err.details || null;

  if (err instanceof multer.MulterError) {
    statusCode = 400;
    code = 'FILE_UPLOAD_ERROR';
    if (err.code === 'LIMIT_FILE_SIZE') {
      message = 'Uploaded file exceeds the maximum allowed size';
    }
  } else if (err.name === 'ValidationError' && err.errors) {
    statusCode = 400;
    code = 'MONGOOSE_VALIDATION_ERROR';
    message = Object.values(err.errors)
      .map((e) => e.message)
      .join('; ');
  } else if (err.name === 'CastError') {
    statusCode = 400;
    code = 'INVALID_IDENTIFIER';
    message = `Invalid identifier for ${err.path || 'field'}`;
  } else if (isDatabaseConnectivityError(err)) {
    statusCode = 503;
    code = 'DATABASE_UNAVAILABLE';
    message = 'Database connection unavailable. Please try again shortly.';
  } else if (err.code === 11000) {
    statusCode = 409;
    code = 'DUPLICATE_RECORD';
    const fields = Object.keys(err.keyPattern || {});
    message = fields.length
      ? `Duplicate value for ${fields.join(', ')}`
      : 'Duplicate record already exists';
  }

  if (statusCode >= 500) {
    logger.error(`${req.method} ${req.originalUrl} -> ${statusCode}: ${err.stack || message}`);
  } else {
    logger.warn(`${req.method} ${req.originalUrl} -> ${statusCode}: ${message}`);
  }

  res.status(statusCode).json({
    success: false,
    error: {
      code,
      message,
      ...(details ? { details } : {}),
      ...(process.env.NODE_ENV === 'development' && statusCode >= 500 ? { stack: err.stack } : {}),
    },
  });
}
