import mongoose from 'mongoose';
import ExcelJS from 'exceljs';
import { Medicine } from '../../models/Medicine.js';
import { MedicineBatch } from '../../models/MedicineBatch.js';
import { StockTransaction } from '../../models/StockTransaction.js';
import { StockAdjustment } from '../../models/StockAdjustment.js';
import { PharmacySettings } from '../../models/PharmacySettings.js';
import { ADJUSTMENT_TYPES, BATCH_STATUS, DEFAULT_EXPIRY_THRESHOLDS } from '../../constants/pharmacy.js';
import { withTransaction } from '../../services/transactionService.js';
import { adjustBatchStock } from '../../services/stockService.js';
import { recordAuditLog } from '../../services/auditLogService.js';
import { buildPaginatedResponse, parsePagination } from '../../utils/pagination.js';
import { syncStockNotificationsForMedicines } from '../../services/notificationService.js';

export async function getInventoryDashboard(clinicId) {
  const now = new Date();
  const cId = new mongoose.Types.ObjectId(clinicId);
  const settings = await PharmacySettings.findOne({ clinicId }).lean();
  const thresholds = settings?.expiryWarningThresholds?.length
    ? settings.expiryWarningThresholds
    : DEFAULT_EXPIRY_THRESHOLDS;
  const expiryWindowDays = Math.min(90, Math.max(...thresholds));
  const warningCutoff = new Date(now.getTime() + expiryWindowDays * 24 * 60 * 60 * 1000);

  const [medicines, batches, recentlyAddedMedicines, recentTransactions] = await Promise.all([
    Medicine.find({ clinicId: cId, isActive: true }).lean(),
    MedicineBatch.find({ clinicId: cId }).lean(),
    Medicine.find({ clinicId: cId, isActive: true }).sort({ createdAt: -1 }).limit(5).lean(),
    StockTransaction.find({ clinicId: cId })
      .populate('medicineId', 'medicineName dosageForm strength')
      .populate('batchId', 'batchNumber')
      .populate('performedBy', 'name role')
      .sort({ timestamp: -1 })
      .limit(10)
      .lean(),
  ]);

  const stockByMedicine = new Map();
  let totalAvailableUnits = 0;
  let totalInventoryPurchaseValue = 0;
  let totalInventorySellingValue = 0;
  let expiringBatchesCount = 0;
  let expiredBatchesCount = 0;
  let expiredStockValue = 0;

  for (const batch of batches) {
    const exp = new Date(batch.expiryDate);
    const isExpired = exp <= now || batch.batchStatus === BATCH_STATUS.EXPIRED;

    if (isExpired && batch.availableQuantity > 0) {
      expiredBatchesCount += 1;
      expiredStockValue += batch.availableQuantity * batch.purchasePrice;
    }

    if (batch.batchStatus === BATCH_STATUS.ACTIVE && batch.availableQuantity > 0 && exp > now) {
      totalAvailableUnits += batch.availableQuantity;
      totalInventoryPurchaseValue += batch.availableQuantity * batch.purchasePrice;
      totalInventorySellingValue += batch.availableQuantity * batch.sellingPrice;

      if (exp <= warningCutoff) {
        expiringBatchesCount += 1;
      }

      const key = String(batch.medicineId);
      stockByMedicine.set(key, (stockByMedicine.get(key) || 0) + batch.availableQuantity);
    }
  }

  let lowStockCount = 0;
  let outOfStockCount = 0;
  const lowStockMedicines = [];

  for (const med of medicines) {
    const qty = stockByMedicine.get(String(med._id)) || 0;
    if (qty === 0) {
      outOfStockCount += 1;
      lowStockMedicines.push({ ...med, availableStock: 0, stockStatus: 'OUT_OF_STOCK' });
    } else if (qty <= med.reorderLevel) {
      lowStockCount += 1;
      lowStockMedicines.push({ ...med, availableStock: qty, stockStatus: 'LOW_STOCK' });
    }
  }

  return {
    summary: {
      totalMedicines: medicines.length,
      totalAvailableUnits,
      totalInventoryPurchaseValue: Number(totalInventoryPurchaseValue.toFixed(2)),
      totalInventorySellingValue: Number(totalInventorySellingValue.toFixed(2)),
      lowStockCount,
      outOfStockCount,
      expiringBatchesCount,
      expiredBatchesCount,
      expiredStockValue: Number(expiredStockValue.toFixed(2)),
      expiryWindowDays,
    },
    recentlyAddedMedicines,
    recentTransactions,
    lowStockMedicines: lowStockMedicines.slice(0, 10),
  };
}

export async function createStockAdjustment(clinicId, actor, data, req) {
  const result = await withTransaction(async (session) => {
    const res = await adjustBatchStock({
      clinicId,
      batchId: data.batchId,
      adjustmentType: data.adjustmentType,
      newQuantity: data.newQuantity,
      reason: data.reason,
      notes: data.notes,
      performedBy: actor._id,
      session,
    });

    await recordAuditLog(
      {
        clinicId,
        user: actor,
        action: 'STOCK_ADJUSTMENT',
        module: 'INVENTORY',
        entityType: 'StockAdjustment',
        entityId: res.adjustment._id,
        description: `Adjusted batch ${res.batch.batchNumber} from ${res.adjustment.previousQuantity} to ${res.adjustment.adjustedQuantity} (${data.adjustmentType}): ${data.reason}`,
        previousData: { availableQuantity: res.adjustment.previousQuantity },
        newData: { availableQuantity: res.adjustment.adjustedQuantity },
        req,
      },
      session
    );

    return res;
  });

  await syncStockNotificationsForMedicines(clinicId, [result.batch.medicineId]);
  return result;
}

export async function submitPhysicalVerification(clinicId, actor, data, req) {
  const affectedMedIds = [];
  const results = await withTransaction(async (session) => {
    const verificationResults = [];
    for (const item of data.items) {
      const batch = await MedicineBatch.findOne({ _id: item.batchId, clinicId }).session(
        session || null
      );
      if (!batch) continue;

      if (batch.availableQuantity !== item.countedQuantity) {
        const adj = await adjustBatchStock({
          clinicId,
          batchId: batch._id,
          adjustmentType: ADJUSTMENT_TYPES.PHYSICAL_VERIFICATION,
          newQuantity: item.countedQuantity,
          reason: data.reason,
          notes: item.notes || '',
          performedBy: actor._id,
          session,
        });
        affectedMedIds.push(batch.medicineId);
        verificationResults.push({
          batchId: batch._id,
          batchNumber: batch.batchNumber,
          systemQuantity: adj.adjustment.previousQuantity,
          countedQuantity: item.countedQuantity,
          discrepancy: adj.adjustment.quantityDelta,
          adjusted: true,
        });
      } else {
        verificationResults.push({
          batchId: batch._id,
          batchNumber: batch.batchNumber,
          systemQuantity: batch.availableQuantity,
          countedQuantity: item.countedQuantity,
          discrepancy: 0,
          adjusted: false,
        });
      }
    }

    await recordAuditLog(
      {
        clinicId,
        user: actor,
        action: 'PHYSICAL_VERIFICATION',
        module: 'INVENTORY',
        description: `Physical verification completed for ${verificationResults.length} batches`,
        newData: { discrepanciesFound: verificationResults.filter((r) => r.adjusted).length },
        req,
      },
      session
    );

    return verificationResults;
  });

  if (affectedMedIds.length > 0) {
    await syncStockNotificationsForMedicines(clinicId, affectedMedIds);
  }
  return results;
}

export async function listStockAdjustments(clinicId, query = {}) {
  const { page, limit, skip } = parsePagination(query);
  const filter = { clinicId };
  if (query.adjustmentType) filter.adjustmentType = query.adjustmentType;
  if (query.medicineId) filter.medicineId = query.medicineId;
  if (query.batchId) filter.batchId = query.batchId;

  const [items, total] = await Promise.all([
    StockAdjustment.find(filter)
      .populate('medicineId', 'medicineName dosageForm strength')
      .populate('batchId', 'batchNumber expiryDate')
      .populate('performedBy', 'name role')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    StockAdjustment.countDocuments(filter),
  ]);

  return buildPaginatedResponse(items, total, { page, limit });
}

export async function listStockTransactions(clinicId, query = {}) {
  const { page, limit, skip } = parsePagination(query, { sortBy: 'timestamp' });
  const filter = { clinicId };

  if (query.transactionType) filter.transactionType = query.transactionType;
  if (query.medicineId && mongoose.isValidObjectId(query.medicineId)) {
    filter.medicineId = query.medicineId;
  }
  if (query.batchId && mongoose.isValidObjectId(query.batchId)) {
    filter.batchId = query.batchId;
  }
  if (query.startDate || query.endDate) {
    filter.timestamp = {};
    if (query.startDate) filter.timestamp.$gte = new Date(query.startDate);
    if (query.endDate) {
      const end = new Date(query.endDate);
      end.setHours(23, 59, 59, 999);
      filter.timestamp.$lte = end;
    }
  }
  if (query.search) {
    const regex = new RegExp(query.search.trim(), 'i');
    filter.$or = [{ description: regex }, { referenceNumber: regex }];
  }

  const [items, total] = await Promise.all([
    StockTransaction.find(filter)
      .populate('medicineId', 'medicineName dosageForm strength')
      .populate('batchId', 'batchNumber expiryDate')
      .populate('performedBy', 'name role')
      .sort({ timestamp: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    StockTransaction.countDocuments(filter),
  ]);

  return buildPaginatedResponse(items, total, { page, limit });
}

export async function exportInventoryWorkbook(clinicId, format = 'xlsx') {
  const batches = await MedicineBatch.find({ clinicId })
    .populate('medicineId', 'medicineName genericName brandName category dosageForm strength manufacturer unit hsnCode reorderLevel')
    .populate('supplierId', 'supplierName')
    .sort({ expiryDate: 1 })
    .lean();

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Pharmacy Inventory');

  sheet.columns = [
    { header: 'Medicine Name', key: 'medicineName', width: 28 },
    { header: 'Generic Name', key: 'genericName', width: 24 },
    { header: 'Category', key: 'category', width: 16 },
    { header: 'Dosage Form', key: 'dosageForm', width: 14 },
    { header: 'Strength', key: 'strength', width: 14 },
    { header: 'Manufacturer', key: 'manufacturer', width: 22 },
    { header: 'Batch Number', key: 'batchNumber', width: 18 },
    { header: 'Expiry Date', key: 'expiryDate', width: 14 },
    { header: 'Batch Status', key: 'batchStatus', width: 14 },
    { header: 'Available Qty', key: 'availableQuantity', width: 14 },
    { header: 'Purchase Price', key: 'purchasePrice', width: 14 },
    { header: 'Selling Price', key: 'sellingPrice', width: 14 },
    { header: 'Purchase Value', key: 'purchaseValue', width: 16 },
    { header: 'Supplier', key: 'supplier', width: 22 },
  ];

  for (const b of batches) {
    const m = b.medicineId || {};
    sheet.addRow({
      medicineName: m.medicineName || '',
      genericName: m.genericName || '',
      category: m.category || '',
      dosageForm: m.dosageForm || '',
      strength: m.strength || '',
      manufacturer: m.manufacturer || '',
      batchNumber: b.batchNumber,
      expiryDate: b.expiryDate ? new Date(b.expiryDate).toISOString().slice(0, 10) : '',
      batchStatus: b.batchStatus,
      availableQuantity: b.availableQuantity,
      purchasePrice: b.purchasePrice,
      sellingPrice: b.sellingPrice,
      purchaseValue: Number((b.availableQuantity * b.purchasePrice).toFixed(2)),
      supplier: b.supplierId?.supplierName || '',
    });
  }

  if (format === 'csv') {
    const buffer = await workbook.csv.writeBuffer();
    return {
      buffer,
      contentType: 'text/csv',
      filename: `inventory-export-${new Date().toISOString().slice(0, 10)}.csv`,
    };
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return {
    buffer,
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    filename: `inventory-export-${new Date().toISOString().slice(0, 10)}.xlsx`,
  };
}
