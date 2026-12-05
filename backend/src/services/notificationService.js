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

async function upsertNotification(clinicId, payload) {
  try {
    const res = await Notification.updateOne(
      { clinicId, dedupeKey: payload.dedupeKey },
      { $setOnInsert: { clinicId, ...payload } },
      { upsert: true }
    );
    return res.upsertedCount > 0 ? 1 : 0;
  } catch (err) {
    if (err.code === 11000) return 0;
    throw err;
  }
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

  // 3. Low-stock and out-of-stock checks
  const [medicines, usableBatches] = await Promise.all([
    Medicine.find({ clinicId, isActive: true }).lean(),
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

  const todayKey = now.toISOString().slice(0, 10);
  for (const med of medicines) {
    const qty = stockMap.get(String(med._id)) || 0;
    if (qty === 0) {
      createdCount += await upsertNotification(clinicId, {
        type: NOTIFICATION_TYPES.OUT_OF_STOCK,
        severity: 'CRITICAL',
        medicineId: med._id,
        title: `Out of Stock: ${med.medicineName}`,
        message: `${med.medicineName} (${med.dosageForm} ${med.strength}) has 0 usable units available.`,
        dedupeKey: `OUT_OF_STOCK:${med._id}:${todayKey}`,
        metadata: { availableStock: 0, reorderLevel: med.reorderLevel },
      });
    } else if (qty <= med.reorderLevel) {
      createdCount += await upsertNotification(clinicId, {
        type: NOTIFICATION_TYPES.LOW_STOCK,
        severity: 'WARNING',
        medicineId: med._id,
        title: `Low Stock: ${med.medicineName}`,
        message: `${med.medicineName} has ${qty} unit(s) remaining (Reorder level: ${med.reorderLevel}).`,
        dedupeKey: `LOW_STOCK:${med._id}:${todayKey}`,
        metadata: { availableStock: qty, reorderLevel: med.reorderLevel },
      });
    }
  }

  // 4. Purchase payment reminders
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
