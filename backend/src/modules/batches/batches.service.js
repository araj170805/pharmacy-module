import mongoose from 'mongoose';
import { Medicine } from '../../models/Medicine.js';
import { MedicineBatch } from '../../models/MedicineBatch.js';
import { StockTransaction } from '../../models/StockTransaction.js';
import { PharmacySettings } from '../../models/PharmacySettings.js';
import { BATCH_STATUS, DEFAULT_EXPIRY_THRESHOLDS, TRANSACTION_TYPES } from '../../constants/pharmacy.js';
import { ConflictError, NotFoundError, ValidationError } from '../../utils/errors.js';
import { buildPaginatedResponse, parsePagination } from '../../utils/pagination.js';
import { withTransaction } from '../../services/transactionService.js';
import { createBatchWithInitialStock } from '../../services/stockService.js';
import { recordAuditLog } from '../../services/auditLogService.js';
import { syncStockNotificationsForMedicines } from '../../services/notificationService.js';

export async function listBatches(clinicId, query = {}) {
  const { page, limit, skip, sort } = parsePagination(query, { sortBy: 'expiryDate' });
  const filter = { clinicId: new mongoose.Types.ObjectId(clinicId) };
  const now = new Date();

  if (query.medicineId && mongoose.isValidObjectId(query.medicineId)) {
    filter.medicineId = new mongoose.Types.ObjectId(query.medicineId);
  }
  if (query.batchStatus) {
    filter.batchStatus = query.batchStatus;
  }
  if (query.onlyAvailable === 'true') {
    filter.availableQuantity = { $gt: 0 };
  }
  if (query.expired === 'true') {
    filter.$or = [{ batchStatus: BATCH_STATUS.EXPIRED }, { expiryDate: { $lte: now } }];
    filter.availableQuantity = { $gt: 0 };
  } else if (query.expiringDays) {
    const days = Number(query.expiringDays);
    if (days > 0) {
      const cutoff = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
      filter.expiryDate = { $gt: now, $lte: cutoff };
      filter.batchStatus = BATCH_STATUS.ACTIVE;
      filter.availableQuantity = { $gt: 0 };
    }
  }

  if (query.search) {
    const regex = new RegExp(query.search.trim(), 'i');
    const matchingMeds = await Medicine.find({
      clinicId,
      $or: [{ medicineName: regex }, { genericName: regex }, { brandName: regex }],
    })
      .select('_id')
      .lean();
    const medIds = matchingMeds.map((m) => m._id);
    filter.$or = [{ batchNumber: regex }, ...(medIds.length ? [{ medicineId: { $in: medIds } }] : [])];
  }

  const sortDirection = query.sortOrder === 'desc' ? -1 : 1;
  const effectiveSort = query.sortBy ? sort : { expiryDate: sortDirection };

  const [items, total] = await Promise.all([
    MedicineBatch.find(filter)
      .populate('medicineId', 'medicineName genericName dosageForm strength unit category')
      .populate('supplierId', 'supplierName')
      .sort(effectiveSort)
      .skip(skip)
      .limit(limit)
      .lean(),
    MedicineBatch.countDocuments(filter),
  ]);

  return buildPaginatedResponse(items, total, { page, limit });
}

export async function getBatchDetails(clinicId, batchId) {
  const batch = await MedicineBatch.findOne({ _id: batchId, clinicId })
    .populate('medicineId')
    .populate('supplierId', 'supplierName phone email')
    .populate('purchaseId', 'purchaseNumber supplierInvoiceNumber purchaseDate')
    .lean();

  if (!batch) throw new NotFoundError('Batch not found');

  const transactions = await StockTransaction.find({ clinicId, batchId })
    .populate('performedBy', 'name email role')
    .sort({ timestamp: -1 })
    .limit(100)
    .lean();

  return { batch, transactions };
}

export async function createBatch(clinicId, actor, data, req) {
  const medicine = await Medicine.findOne({ _id: data.medicineId, clinicId });
  if (!medicine) throw new NotFoundError('Medicine not found');

  const normalizedBatchNumber = data.batchNumber.trim().toUpperCase();
  const duplicate = await MedicineBatch.findOne({
    clinicId,
    medicineId: medicine._id,
    batchNumber: normalizedBatchNumber,
  });
  if (duplicate) {
    throw new ConflictError(
      `Batch ${normalizedBatchNumber} already exists for ${medicine.medicineName}`
    );
  }

  const batch = await withTransaction(async (session) => {
    const created = await createBatchWithInitialStock({
      clinicId,
      medicineId: medicine._id,
      batchNumber: normalizedBatchNumber,
      manufacturingDate: data.manufacturingDate || null,
      expiryDate: data.expiryDate,
      quantityReceived: data.quantityReceived,
      purchasePrice: data.purchasePrice,
      sellingPrice: data.sellingPrice,
      mrp: data.mrp ?? data.sellingPrice,
      gstRate: data.gstRate ?? medicine.gstRate ?? 12,
      supplierId: data.supplierId || null,
      transactionType: TRANSACTION_TYPES.OPENING_STOCK,
      referenceType: 'MANUAL_BATCH',
      description: `Manual batch entry for ${medicine.medicineName} (${normalizedBatchNumber})`,
      performedBy: actor._id,
      notes: data.notes || '',
      session,
    });

    await recordAuditLog(
      {
        clinicId,
        user: actor,
        action: 'BATCH_CREATE',
        module: 'BATCHES',
        entityType: 'MedicineBatch',
        entityId: created._id,
        description: `Added batch ${normalizedBatchNumber} (${data.quantityReceived} units) for ${medicine.medicineName}`,
        newData: created.toObject(),
        req,
      },
      session
    );

    return created;
  });

  await syncStockNotificationsForMedicines(clinicId, [medicine._id]);
  return batch;
}

export async function updateBatch(clinicId, actor, batchId, data, req) {
  const batch = await MedicineBatch.findOne({ _id: batchId, clinicId });
  if (!batch) throw new NotFoundError('Batch not found');

  const prev = batch.toObject();

  if (data.batchStatus === BATCH_STATUS.ACTIVE && batch.expiryDate <= new Date()) {
    throw new ValidationError('Cannot set an expired batch back to ACTIVE status');
  }

  if (data.sellingPrice !== undefined) batch.sellingPrice = data.sellingPrice;
  if (data.purchasePrice !== undefined) batch.purchasePrice = data.purchasePrice;
  if (data.mrp !== undefined) batch.mrp = data.mrp;
  if (data.batchStatus !== undefined) batch.batchStatus = data.batchStatus;
  if (data.notes !== undefined) batch.notes = data.notes;
  batch.updatedBy = actor._id;
  await batch.save();

  await recordAuditLog({
    clinicId,
    user: actor,
    action: 'BATCH_UPDATE',
    module: 'BATCHES',
    entityType: 'MedicineBatch',
    entityId: batch._id,
    description: `Updated batch ${batch.batchNumber}`,
    previousData: prev,
    newData: batch.toObject(),
    req,
  });

  await syncStockNotificationsForMedicines(clinicId, [batch.medicineId]);
  return batch;
}

export async function getExpiryManagementSummary(clinicId) {
  const settings = await PharmacySettings.findOne({ clinicId }).lean();
  const thresholds = (
    settings?.expiryWarningThresholds?.length
      ? [...settings.expiryWarningThresholds]
      : [...DEFAULT_EXPIRY_THRESHOLDS]
  ).sort((a, b) => a - b);

  const now = new Date();
  const batches = await MedicineBatch.find({
    clinicId,
    availableQuantity: { $gt: 0 },
  })
    .populate('medicineId', 'medicineName genericName dosageForm strength unit')
    .populate('supplierId', 'supplierName')
    .sort({ expiryDate: 1 })
    .lean();

  const expired = [];
  const buckets = Object.fromEntries(thresholds.map((d) => [d, []]));

  for (const batch of batches) {
    const exp = new Date(batch.expiryDate);
    if (exp <= now || batch.batchStatus === BATCH_STATUS.EXPIRED) {
      expired.push({
        ...batch,
        daysToExpiry: Math.ceil((exp - now) / (1000 * 60 * 60 * 24)),
        stockValue: batch.availableQuantity * batch.purchasePrice,
      });
      continue;
    }

    if (batch.batchStatus !== BATCH_STATUS.ACTIVE) continue;

    const daysLeft = Math.ceil((exp - now) / (1000 * 60 * 60 * 24));
    for (const threshold of thresholds) {
      if (daysLeft <= threshold) {
        buckets[threshold].push({
          ...batch,
          daysToExpiry: daysLeft,
          stockValue: batch.availableQuantity * batch.purchasePrice,
        });
        break;
      }
    }
  }

  return {
    thresholds,
    expired,
    buckets,
    expiredValue: expired.reduce((s, b) => s + b.stockValue, 0),
  };
}
