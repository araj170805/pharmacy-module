import { MedicineBatch } from '../models/MedicineBatch.js';
import { StockTransaction } from '../models/StockTransaction.js';
import { StockAdjustment } from '../models/StockAdjustment.js';
import { BATCH_STATUS, TRANSACTION_TYPES } from '../constants/pharmacy.js';
import { ConflictError, NotFoundError, ValidationError } from '../utils/errors.js';
import { getNextSequenceNumber } from './invoiceNumberService.js';

export async function createStockTransaction(payload, session = null) {
  if (session) {
    const [tx] = await StockTransaction.create([payload], { session });
    return tx;
  }
  return StockTransaction.create(payload);
}

export async function deductBatchStock({
  clinicId,
  batchId,
  quantity,
  transactionType,
  referenceType = '',
  referenceId = null,
  referenceNumber = '',
  description,
  performedBy,
  allowNonActive = false,
  session = null,
}) {
  if (!Number.isFinite(quantity) || quantity <= 0) {
    throw new ValidationError('Deduction quantity must be a positive number');
  }

  const now = new Date();
  const filter = {
    _id: batchId,
    clinicId,
    availableQuantity: { $gte: quantity },
  };

  if (!allowNonActive) {
    filter.batchStatus = BATCH_STATUS.ACTIVE;
    filter.expiryDate = { $gt: now };
  }

  const beforeBatch = await MedicineBatch.findOneAndUpdate(
    filter,
    { $inc: { availableQuantity: -quantity } },
    { new: false, session: session || undefined }
  );

  if (!beforeBatch) {
    const existing = await MedicineBatch.findOne({ _id: batchId, clinicId }).session(
      session || null
    );
    if (!existing) {
      throw new NotFoundError('Batch not found');
    }
    if (!allowNonActive && existing.expiryDate <= now) {
      throw new ValidationError(`Batch ${existing.batchNumber} is expired and cannot be deducted`);
    }
    if (!allowNonActive && existing.batchStatus !== BATCH_STATUS.ACTIVE) {
      throw new ValidationError(
        `Batch ${existing.batchNumber} status is ${existing.batchStatus} and cannot be sold`
      );
    }
    throw new ConflictError(
      `Insufficient stock in batch ${existing.batchNumber}. Available: ${existing.availableQuantity}, Requested: ${quantity}`
    );
  }

  const previousStock = beforeBatch.availableQuantity;
  const newStock = previousStock - quantity;

  if (newStock === 0 && beforeBatch.batchStatus === BATCH_STATUS.ACTIVE) {
    await MedicineBatch.updateOne(
      { _id: batchId, clinicId, availableQuantity: 0, batchStatus: BATCH_STATUS.ACTIVE },
      { $set: { batchStatus: BATCH_STATUS.DEPLETED } },
      { session: session || undefined }
    );
  }

  const tx = await createStockTransaction(
    {
      clinicId,
      medicineId: beforeBatch.medicineId,
      batchId: beforeBatch._id,
      transactionType,
      quantity: -quantity,
      previousStock,
      newStock,
      unitCost: beforeBatch.purchasePrice,
      referenceType,
      referenceId,
      referenceNumber,
      description,
      performedBy,
      timestamp: new Date(),
    },
    session
  );

  return { batch: beforeBatch, previousStock, newStock, transaction: tx };
}

export async function increaseBatchStock({
  clinicId,
  batchId,
  quantity,
  transactionType,
  unitCost = null,
  referenceType = '',
  referenceId = null,
  referenceNumber = '',
  description,
  performedBy,
  reactivateIfDepleted = true,
  session = null,
}) {
  if (!Number.isFinite(quantity) || quantity <= 0) {
    throw new ValidationError('Increase quantity must be a positive number');
  }

  const beforeBatch = await MedicineBatch.findOneAndUpdate(
    { _id: batchId, clinicId },
    { $inc: { availableQuantity: quantity } },
    { new: false, session: session || undefined }
  );

  if (!beforeBatch) {
    throw new NotFoundError('Batch not found');
  }

  const previousStock = beforeBatch.availableQuantity;
  const newStock = previousStock + quantity;

  if (
    reactivateIfDepleted &&
    beforeBatch.batchStatus === BATCH_STATUS.DEPLETED &&
    beforeBatch.expiryDate > new Date()
  ) {
    await MedicineBatch.updateOne(
      { _id: batchId, clinicId, batchStatus: BATCH_STATUS.DEPLETED },
      { $set: { batchStatus: BATCH_STATUS.ACTIVE } },
      { session: session || undefined }
    );
  }

  const tx = await createStockTransaction(
    {
      clinicId,
      medicineId: beforeBatch.medicineId,
      batchId: beforeBatch._id,
      transactionType,
      quantity,
      previousStock,
      newStock,
      unitCost: unitCost ?? beforeBatch.purchasePrice,
      referenceType,
      referenceId,
      referenceNumber,
      description,
      performedBy,
      timestamp: new Date(),
    },
    session
  );

  return { batch: beforeBatch, previousStock, newStock, transaction: tx };
}

export async function createBatchWithInitialStock({
  clinicId,
  medicineId,
  batchNumber,
  manufacturingDate,
  expiryDate,
  quantityReceived,
  purchasePrice,
  sellingPrice,
  mrp,
  gstRate,
  supplierId = null,
  purchaseId = null,
  transactionType = TRANSACTION_TYPES.OPENING_STOCK,
  referenceType = 'BATCH_CREATION',
  referenceId = null,
  referenceNumber = '',
  description = 'Initial batch stock entry',
  performedBy,
  notes = '',
  session = null,
}) {
  const normalizedBatchNumber = String(batchNumber).trim().toUpperCase();
  const expDate = new Date(expiryDate);
  const mfgDate = manufacturingDate ? new Date(manufacturingDate) : undefined;
  const now = new Date();

  if (Number.isNaN(expDate.getTime())) {
    throw new ValidationError('Invalid expiry date');
  }
  if (mfgDate && Number.isNaN(mfgDate.getTime())) {
    throw new ValidationError('Invalid manufacturing date');
  }
  if (mfgDate && mfgDate >= expDate) {
    throw new ValidationError('Manufacturing date must be before expiry date');
  }
  if (!Number.isFinite(quantityReceived) || quantityReceived < 0) {
    throw new ValidationError('Batch quantity cannot be negative');
  }

  let status = BATCH_STATUS.ACTIVE;
  if (expDate <= now) {
    status = BATCH_STATUS.EXPIRED;
  } else if (quantityReceived === 0) {
    status = BATCH_STATUS.DEPLETED;
  }

  const batchDoc = {
    clinicId,
    medicineId,
    batchNumber: normalizedBatchNumber,
    manufacturingDate: mfgDate,
    expiryDate: expDate,
    quantityReceived,
    availableQuantity: quantityReceived,
    reservedQuantity: 0,
    purchasePrice,
    sellingPrice,
    mrp: mrp ?? sellingPrice,
    gstRate: gstRate ?? 12,
    supplierId,
    purchaseId,
    batchStatus: status,
    notes,
    createdBy: performedBy,
    updatedBy: performedBy,
  };

  let createdBatch;
  if (session) {
    [createdBatch] = await MedicineBatch.create([batchDoc], { session });
  } else {
    createdBatch = await MedicineBatch.create(batchDoc);
  }

  if (quantityReceived > 0) {
    await createStockTransaction(
      {
        clinicId,
        medicineId,
        batchId: createdBatch._id,
        transactionType,
        quantity: quantityReceived,
        previousStock: 0,
        newStock: quantityReceived,
        unitCost: purchasePrice,
        referenceType,
        referenceId: referenceId || createdBatch._id,
        referenceNumber: referenceNumber || normalizedBatchNumber,
        description,
        performedBy,
        timestamp: new Date(),
      },
      session
    );
  }

  return createdBatch;
}

export async function adjustBatchStock({
  clinicId,
  batchId,
  adjustmentType,
  newQuantity,
  reason,
  notes = '',
  performedBy,
  session = null,
}) {
  if (!reason || String(reason).trim().length < 3) {
    throw new ValidationError('A valid reason (at least 3 characters) is required for stock adjustment');
  }
  if (!Number.isFinite(newQuantity) || newQuantity < 0) {
    throw new ValidationError('Adjusted stock quantity cannot be negative');
  }

  const batch = await MedicineBatch.findOne({ _id: batchId, clinicId }).session(session || null);
  if (!batch) {
    throw new NotFoundError('Batch not found');
  }

  const previousQuantity = batch.availableQuantity;
  const quantityDelta = newQuantity - previousQuantity;

  let nextStatus = batch.batchStatus;
  if (adjustmentType === 'DAMAGED') {
    nextStatus = newQuantity === 0 ? BATCH_STATUS.DAMAGED : BATCH_STATUS.DAMAGED;
  } else if (adjustmentType === 'EXPIRED') {
    nextStatus = BATCH_STATUS.EXPIRED;
  } else if (newQuantity === 0) {
    nextStatus = BATCH_STATUS.DEPLETED;
  } else if (batch.expiryDate > new Date() && batch.batchStatus === BATCH_STATUS.DEPLETED) {
    nextStatus = BATCH_STATUS.ACTIVE;
  } else if (batch.expiryDate <= new Date()) {
    nextStatus = BATCH_STATUS.EXPIRED;
  }

  const updatedBatch = await MedicineBatch.findOneAndUpdate(
    { _id: batchId, clinicId, availableQuantity: previousQuantity },
    {
      $set: {
        availableQuantity: newQuantity,
        batchStatus: nextStatus,
        updatedBy: performedBy,
      },
    },
    { new: true, session: session || undefined }
  );

  if (!updatedBatch) {
    throw new ConflictError('Batch stock changed concurrently. Please retry adjustment.');
  }

  const adjustmentNumber = await getNextSequenceNumber(clinicId, 'ADJUSTMENT', 'ADJ', session);
  const adjDoc = {
    clinicId,
    adjustmentNumber,
    medicineId: batch.medicineId,
    batchId: batch._id,
    adjustmentType,
    previousQuantity,
    adjustedQuantity: newQuantity,
    quantityDelta,
    reason: String(reason).trim(),
    notes,
    performedBy,
  };

  let adjustment;
  if (session) {
    [adjustment] = await StockAdjustment.create([adjDoc], { session });
  } else {
    adjustment = await StockAdjustment.create(adjDoc);
  }

  let txType = TRANSACTION_TYPES.ADJUSTMENT;
  if (adjustmentType === 'DAMAGED') txType = TRANSACTION_TYPES.DAMAGE;
  else if (adjustmentType === 'EXPIRED') txType = TRANSACTION_TYPES.EXPIRED;
  else if (adjustmentType === 'OPENING_STOCK') txType = TRANSACTION_TYPES.OPENING_STOCK;

  await createStockTransaction(
    {
      clinicId,
      medicineId: batch.medicineId,
      batchId: batch._id,
      transactionType: txType,
      quantity: quantityDelta,
      previousStock: previousQuantity,
      newStock: newQuantity,
      unitCost: batch.purchasePrice,
      referenceType: 'STOCK_ADJUSTMENT',
      referenceId: adjustment._id,
      referenceNumber: adjustmentNumber,
      description: `${adjustmentType}: ${String(reason).trim()}`,
      performedBy,
      timestamp: new Date(),
    },
    session
  );

  return { adjustment, batch: updatedBatch };
}
