import { PharmacySettings } from '../../models/PharmacySettings.js';
import { Medicine } from '../../models/Medicine.js';
import { MedicineBatch } from '../../models/MedicineBatch.js';
import { Supplier } from '../../models/Supplier.js';
import { Purchase } from '../../models/Purchase.js';
import { Sale } from '../../models/Sale.js';
import { SaleItem } from '../../models/SaleItem.js';
import { SalesReturn } from '../../models/SalesReturn.js';
import { Payment } from '../../models/Payment.js';
import { StockTransaction } from '../../models/StockTransaction.js';
import { StockAdjustment } from '../../models/StockAdjustment.js';
import { recordAuditLog } from '../../services/auditLogService.js';
import { DEFAULT_EXPIRY_THRESHOLDS } from '../../constants/pharmacy.js';
import { ValidationError } from '../../utils/errors.js';

export async function getClinicSettings(clinicId) {
  let settings = await PharmacySettings.findOne({ clinicId }).lean();
  if (!settings) {
    settings = await PharmacySettings.create({
      clinicId,
      expiryWarningThresholds: [...DEFAULT_EXPIRY_THRESHOLDS],
    });
    settings = settings.toObject();
  }
  return settings;
}

export async function updateClinicSettings(clinicId, actor, data, req) {
  const previous = await PharmacySettings.findOne({ clinicId }).lean();

  if (data.expiryWarningThresholds) {
    data.expiryWarningThresholds = Array.from(new Set(data.expiryWarningThresholds)).sort(
      (a, b) => b - a
    );
  }

  const updated = await PharmacySettings.findOneAndUpdate(
    { clinicId },
    {
      $set: {
        ...data,
        updatedBy: actor._id,
      },
    },
    { upsert: true, new: true, runValidators: true }
  );

  await recordAuditLog({
    clinicId,
    user: actor,
    action: 'SETTINGS_UPDATE',
    module: 'SETTINGS',
    entityType: 'PharmacySettings',
    entityId: updated._id,
    description: 'Updated pharmacy configuration settings',
    previousData: previous,
    newData: updated.toObject(),
    req,
  });

  return updated;
}

export async function exportClinicBackup(clinicId, actor, req) {
  const [
    settings,
    medicines,
    batches,
    suppliers,
    purchases,
    sales,
    saleItems,
    salesReturns,
    payments,
    stockTransactions,
    stockAdjustments,
  ] = await Promise.all([
    PharmacySettings.findOne({ clinicId }).lean(),
    Medicine.find({ clinicId }).lean(),
    MedicineBatch.find({ clinicId }).lean(),
    Supplier.find({ clinicId }).lean(),
    Purchase.find({ clinicId }).lean(),
    Sale.find({ clinicId }).lean(),
    SaleItem.find({ clinicId }).lean(),
    SalesReturn.find({ clinicId }).lean(),
    Payment.find({ clinicId }).lean(),
    StockTransaction.find({ clinicId }).lean(),
    StockAdjustment.find({ clinicId }).lean(),
  ]);

  await recordAuditLog({
    clinicId,
    user: actor,
    action: 'BACKUP_EXPORT',
    module: 'SETTINGS',
    description: `Exported pharmacy data backup (${medicines.length} medicines, ${batches.length} batches)`,
    req,
  });

  return {
    exportedAt: new Date().toISOString(),
    version: '1.0',
    clinicId: String(clinicId),
    counts: {
      medicines: medicines.length,
      batches: batches.length,
      suppliers: suppliers.length,
      purchases: purchases.length,
      sales: sales.length,
      saleItems: saleItems.length,
      salesReturns: salesReturns.length,
      payments: payments.length,
      stockTransactions: stockTransactions.length,
      stockAdjustments: stockAdjustments.length,
    },
    data: {
      settings,
      medicines,
      batches,
      suppliers,
      purchases,
      sales,
      saleItems,
      salesReturns,
      payments,
      stockTransactions,
      stockAdjustments,
    },
  };
}

export async function validateAndRestoreBackup(clinicId, actor, payload, req) {
  if (!payload || !payload.data || payload.version !== '1.0') {
    throw new ValidationError('Invalid backup payload format or unsupported backup version');
  }
  if (payload.clinicId && String(payload.clinicId) !== String(clinicId)) {
    throw new ValidationError('Backup belongs to a different clinic and cannot be restored here');
  }

  const { settings } = payload.data;
  if (settings) {
    const cleanSettings = { ...settings };
    delete cleanSettings._id;
    delete cleanSettings.clinicId;
    delete cleanSettings.createdAt;
    delete cleanSettings.updatedAt;
    await PharmacySettings.findOneAndUpdate(
      { clinicId },
      { $set: { ...cleanSettings, updatedBy: actor._id } },
      { upsert: true }
    );
  }

  await recordAuditLog({
    clinicId,
    user: actor,
    action: 'BACKUP_RESTORE_VALIDATED',
    module: 'SETTINGS',
    description: 'Validated and restored pharmacy settings from backup archive',
    req,
  });

  return {
    restoredSettings: Boolean(settings),
    message: 'Backup validated and settings restored. Historical ledgers were preserved safely.',
  };
}
