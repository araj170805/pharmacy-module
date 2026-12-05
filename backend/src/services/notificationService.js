import mongoose from 'mongoose';
import { Clinic } from '../models/Clinic.js';
import { PharmacySettings } from '../models/PharmacySettings.js';
import { Medicine } from '../models/Medicine.js';
import { MedicineBatch } from '../models/MedicineBatch.js';
import { Purchase } from '../models/Purchase.js';
import { Notification } from '../models/Notification.js';
import {
  BATCH_STATUS,
  DEFAULT_EXPIRY_THRESHOLDS,
  NOTIFICATION_TYPES,
  PAYMENT_STATUS,
  PURCHASE_STATUS,
} from '../constants/pharmacy.js';
import logger from '../config/logger.js';

async function upsertNotification(clinicId, payload, { updateOnExisting = false } = {}) {
  try {
    const updateDoc = updateOnExisting
      ? {
          $setOnInsert: {
            clinicId,
            type: payload.type,
            severity: payload.severity,
            thresholdDays: payload.thresholdDays ?? null,
            medicineId: payload.medicineId ?? null,
            batchId: payload.batchId ?? null,
            purchaseId: payload.purchaseId ?? null,
            title: payload.title,
            dedupeKey: payload.dedupeKey,
            isRead: false,
          },
          $set: {
            message: payload.message,
            metadata: payload.metadata || {},
          },
        }
      : { $setOnInsert: { clinicId, ...payload } };

    const res = await Notification.updateOne(
      { clinicId, dedupeKey: payload.dedupeKey },
      updateDoc,
      { upsert: true }
    );
    return res.upsertedCount > 0 ? 1 : 0;
  } catch (err) {
    if (err.code === 11000) return 0;
    throw err;
  }
}

async function applyStockStateNotification(clinicId, med, availableStock) {
  const displayName = med.strength ? `${med.medicineName} ${med.strength}` : med.medicineName;
  const lowKey = `LOW_STOCK:${med._id}`;
  const outKey = `OUT_OF_STOCK:${med._id}`;

  if (!med.isActive) {
    await Notification.deleteMany({ clinicId, dedupeKey: { $in: [lowKey, outKey] } });
    return 0;
  }

  if (availableStock === 0) {
    await Notification.deleteMany({ clinicId, dedupeKey: lowKey });
    return upsertNotification(
      clinicId,
      {
        type: NOTIFICATION_TYPES.OUT_OF_STOCK,
        severity: 'CRITICAL',
        medicineId: med._id,
        title: `Out of Stock: ${displayName}`,
        message: `Out of stock alert: ${displayName} has 0 usable units remaining. Reorder level is ${med.reorderLevel} units.`,
        dedupeKey: outKey,
        metadata: { availableStock: 0, reorderLevel: med.reorderLevel },
      },
      { updateOnExisting: true }
    );
  }

  if (availableStock <= med.reorderLevel) {
    await Notification.deleteMany({ clinicId, dedupeKey: outKey });
    return upsertNotification(
      clinicId,
      {
        type: NOTIFICATION_TYPES.LOW_STOCK,
        severity: 'WARNING',
        medicineId: med._id,
        title: `Low Stock: ${displayName}`,
        message: `Low stock alert: ${displayName} has only ${availableStock} unit${
          availableStock === 1 ? '' : 's'
        } remaining. Reorder level is ${med.reorderLevel} units.`,
        dedupeKey: lowKey,
        metadata: { availableStock, reorderLevel: med.reorderLevel },
      },
      { updateOnExisting: true }
    );
  }

  // Stock is healthy (> reorderLevel): resolve active low-stock / out-of-stock alerts
  await Notification.deleteMany({
    clinicId,
    medicineId: med._id,
    type: { $in: [NOTIFICATION_TYPES.LOW_STOCK, NOTIFICATION_TYPES.OUT_OF_STOCK] },
  });
  return 0;
}

export async function syncStockNotificationsForMedicine(clinicId, medicineId, now = new Date()) {
  const med = await Medicine.findOne({ _id: medicineId, clinicId }).lean();
  if (!med) return 0;

  const agg = await MedicineBatch.aggregate([
    {
      $match: {
        clinicId: new mongoose.Types.ObjectId(clinicId),
        medicineId: new mongoose.Types.ObjectId(medicineId),
        batchStatus: BATCH_STATUS.ACTIVE,
        availableQuantity: { $gt: 0 },
        expiryDate: { $gt: now },
      },
    },
    {
      $group: {
        _id: null,
        total: { $sum: '$availableQuantity' },
      },
    },
  ]);

  const availableStock = agg[0]?.total || 0;
  return applyStockStateNotification(clinicId, med, availableStock);
}

export async function syncStockNotificationsForMedicines(clinicId, medicineIds = []) {
  const uniqueIds = Array.from(
    new Set(medicineIds.filter(Boolean).map((id) => String(id)))
  );
  if (uniqueIds.length === 0) return 0;

  let createdCount = 0;
  const now = new Date();

  for (const medId of uniqueIds) {
    try {
      createdCount += await syncStockNotificationsForMedicine(clinicId, medId, now);
    } catch (err) {
      logger.error(
        `Low-stock notification evaluation failed for clinic=${clinicId} medicine=${medId}: ${err.message}`
      );
    }
  }

  return createdCount;
}

export async function runNotificationChecksForClinic(clinicId) {
  const now = new Date();
  const settings = await PharmacySettings.findOne({ clinicId }).lean();
  const thresholds = (
    settings?.expiryWarningThresholds?.length
      ? [...settings.expiryWarningThresholds]
      : [...DEFAULT_EXPIRY_THRESHOLDS]
  ).sort((a, b) => a - b);

  let createdCount = 0;

  // 1. Mark newly expired active batches as EXPIRED
  const newlyExpiredBatches = await MedicineBatch.find({
    clinicId,
    batchStatus: BATCH_STATUS.ACTIVE,
    expiryDate: { $lte: now },
  }).populate('medicineId', 'medicineName');

  for (const batch of newlyExpiredBatches) {
    batch.batchStatus = BATCH_STATUS.EXPIRED;
    await batch.save();

    if (batch.availableQuantity > 0) {
      createdCount += await upsertNotification(clinicId, {
        type: NOTIFICATION_TYPES.EXPIRED_BATCH,
        severity: 'CRITICAL',
        medicineId: batch.medicineId?._id || batch.medicineId,
        batchId: batch._id,
        title: `Expired Batch: ${batch.medicineId?.medicineName || 'Medicine'}`,
        message: `Batch ${batch.batchNumber} expired on ${new Date(batch.expiryDate)
          .toISOString()
          .slice(0, 10)} with ${batch.availableQuantity} unit(s) remaining.`,
        dedupeKey: `EXPIRED_BATCH:${batch._id}`,
        metadata: {
          batchNumber: batch.batchNumber,
          availableQuantity: batch.availableQuantity,
          expiryDate: batch.expiryDate,
        },
      });
    }
  }

  // Also ensure any previously EXPIRED batch with stock has a notification
  const existingExpiredBatches = await MedicineBatch.find({
    clinicId,
    batchStatus: BATCH_STATUS.EXPIRED,
    availableQuantity: { $gt: 0 },
  })
    .populate('medicineId', 'medicineName')
    .lean();

  for (const batch of existingExpiredBatches) {
    createdCount += await upsertNotification(clinicId, {
      type: NOTIFICATION_TYPES.EXPIRED_BATCH,
      severity: 'CRITICAL',
      medicineId: batch.medicineId?._id || batch.medicineId,
      batchId: batch._id,
      title: `Expired Batch: ${batch.medicineId?.medicineName || 'Medicine'}`,
      message: `Batch ${batch.batchNumber} is expired with ${batch.availableQuantity} unit(s) still in stock.`,
      dedupeKey: `EXPIRED_BATCH:${batch._id}`,
      metadata: {
        batchNumber: batch.batchNumber,
        availableQuantity: batch.availableQuantity,
        expiryDate: batch.expiryDate,
      },
    });
  }

  // 2. Expiry warnings against configurable thresholds
  const maxThreshold = thresholds[thresholds.length - 1] || 180;
  const maxCutoff = new Date(now.getTime() + maxThreshold * 24 * 60 * 60 * 1000);

  const activeExpiringBatches = await MedicineBatch.find({
    clinicId,
    batchStatus: BATCH_STATUS.ACTIVE,
    availableQuantity: { $gt: 0 },
    expiryDate: { $gt: now, $lte: maxCutoff },
  })
    .populate('medicineId', 'medicineName')
    .lean();

  for (const batch of activeExpiringBatches) {
    const daysLeft = Math.ceil((new Date(batch.expiryDate) - now) / (1000 * 60 * 60 * 24));
    const matchedThreshold = thresholds.find((t) => daysLeft <= t);
    if (!matchedThreshold) continue;

    const severity = matchedThreshold <= 15 ? 'CRITICAL' : matchedThreshold <= 60 ? 'WARNING' : 'INFO';
    createdCount += await upsertNotification(clinicId, {
      type: NOTIFICATION_TYPES.EXPIRY_WARNING,
      severity,
      thresholdDays: matchedThreshold,
      medicineId: batch.medicineId?._id || batch.medicineId,
      batchId: batch._id,
      title: `Expiring in <= ${matchedThreshold} days: ${batch.medicineId?.medicineName || 'Medicine'}`,
      message: `Batch ${batch.batchNumber} expires in ${daysLeft} day(s) (${new Date(
        batch.expiryDate
      )
        .toISOString()
        .slice(0, 10)}). Available: ${batch.availableQuantity} units.`,
      dedupeKey: `EXPIRY:${batch._id}:${matchedThreshold}`,
      metadata: {
        batchNumber: batch.batchNumber,
        daysLeft,
        thresholdDays: matchedThreshold,
        availableQuantity: batch.availableQuantity,
      },
    });
  }

  // 3. Low-stock and out-of-stock checks (active state deduplication + recovery)
  const [medicines, usableBatches] = await Promise.all([
    Medicine.find({ clinicId }).lean(),
    MedicineBatch.find({
      clinicId,
      batchStatus: BATCH_STATUS.ACTIVE,
      availableQuantity: { $gt: 0 },
      expiryDate: { $gt: now },
    }).lean(),
  ]);

  const stockMap = new Map();
  for (const b of usableBatches) {
    const key = String(b.medicineId);
    stockMap.set(key, (stockMap.get(key) || 0) + b.availableQuantity);
  }

  for (const med of medicines) {
    const qty = stockMap.get(String(med._id)) || 0;
    createdCount += await applyStockStateNotification(clinicId, med, qty);
  }

  // 4. Purchase payment reminders
  const todayKey = now.toISOString().slice(0, 10);
  const reminderCutoff = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);
  const duePurchases = await Purchase.find({
    clinicId,
    purchaseStatus: PURCHASE_STATUS.CONFIRMED,
    paymentStatus: { $in: [PAYMENT_STATUS.UNPAID, PAYMENT_STATUS.PARTIAL] },
    dueAmount: { $gt: 0 },
    dueDate: { $lte: reminderCutoff },
  })
    .populate('supplierId', 'supplierName')
    .lean();

  for (const p of duePurchases) {
    createdCount += await upsertNotification(clinicId, {
      type: NOTIFICATION_TYPES.PURCHASE_REMINDER,
      severity: new Date(p.dueDate) < now ? 'CRITICAL' : 'WARNING',
      purchaseId: p._id,
      title: `Purchase Payment Due: ${p.purchaseNumber}`,
      message: `Payment of ${p.dueAmount.toFixed(2)} to ${
        p.supplierId?.supplierName || 'Supplier'
      } is due on ${new Date(p.dueDate).toISOString().slice(0, 10)}.`,
      dedupeKey: `PURCHASE_DUE:${p._id}:${todayKey}`,
      metadata: { dueAmount: p.dueAmount, dueDate: p.dueDate },
    });
  }

  return { createdCount, thresholds };
}

export async function runNotificationChecksForAllClinics() {
  const clinics = await Clinic.find({ isActive: true }).select('_id code').lean();
  let totalCreated = 0;
  for (const clinic of clinics) {
    try {
      const res = await runNotificationChecksForClinic(clinic._id);
      totalCreated += res.createdCount;
    } catch (err) {
      logger.error(`Notification check failed for clinic ${clinic.code}: ${err.message}`);
    }
  }
  return { clinicsChecked: clinics.length, totalCreated };
}
