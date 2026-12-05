import mongoose from 'mongoose';
import { Medicine, buildMedicineSignature } from '../../models/Medicine.js';
import { MedicineBatch } from '../../models/MedicineBatch.js';
import { PharmacySettings } from '../../models/PharmacySettings.js';
import { BATCH_STATUS, DEFAULT_EXPIRY_THRESHOLDS } from '../../constants/pharmacy.js';
import { ConflictError, NotFoundError } from '../../utils/errors.js';
import { buildPaginatedResponse, parsePagination } from '../../utils/pagination.js';
import { recordAuditLog } from '../../services/auditLogService.js';
import { syncStockNotificationsForMedicines } from '../../services/notificationService.js';

export async function listMedicines(clinicId, query = {}) {
  const { page, limit, skip, sortBy, sortOrder } = parsePagination(query, {
    sortBy: 'medicineName',
  });
  const now = new Date();

  const settings = await PharmacySettings.findOne({ clinicId }).lean();
  const thresholds = settings?.expiryWarningThresholds?.length
    ? settings.expiryWarningThresholds
    : DEFAULT_EXPIRY_THRESHOLDS;
  const maxWarningDays = Number(query.expiringDays) || Math.min(...thresholds, 90);
  const warningCutoff = new Date(now.getTime() + maxWarningDays * 24 * 60 * 60 * 1000);

  const medMatch = { clinicId: new mongoose.Types.ObjectId(clinicId) };

  if (query.status === 'active' || query.isActive === 'true') {
    medMatch.isActive = true;
  } else if (query.status === 'inactive' || query.isActive === 'false') {
    medMatch.isActive = false;
  }

  if (query.category) medMatch.category = query.category;
  if (query.dosageForm) medMatch.dosageForm = query.dosageForm;
  if (query.manufacturer) medMatch.manufacturer = new RegExp(query.manufacturer.trim(), 'i');
  if (query.prescriptionRequired !== undefined && query.prescriptionRequired !== '') {
    medMatch.prescriptionRequired = query.prescriptionRequired === 'true';
  }

  const searchTerm = query.search ? String(query.search).trim() : '';

  const pipeline = [
    { $match: medMatch },
    {
      $lookup: {
        from: 'medicinebatches',
        let: { medId: '$_id', cId: '$clinicId' },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [{ $eq: ['$medicineId', '$$medId'] }, { $eq: ['$clinicId', '$$cId'] }],
              },
            },
          },
        ],
        as: 'batches',
      },
    },
  ];

  if (searchTerm) {
    const regex = new RegExp(searchTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    pipeline.push({
      $match: {
        $or: [
          { medicineName: regex },
          { genericName: regex },
          { brandName: regex },
          { category: regex },
          { strength: regex },
          { dosageForm: regex },
          { manufacturer: regex },
          { barcode: regex },
          { 'batches.batchNumber': regex },
        ],
      },
    });
  }

  if (query.batchNumber) {
    const batchRegex = new RegExp(query.batchNumber.trim(), 'i');
    pipeline.push({ $match: { 'batches.batchNumber': batchRegex } });
  }

  if (query.supplierId && mongoose.isValidObjectId(query.supplierId)) {
    pipeline.push({
      $match: { 'batches.supplierId': new mongoose.Types.ObjectId(query.supplierId) },
    });
  }

  pipeline.push({
    $addFields: {
      usableBatches: {
        $filter: {
          input: '$batches',
          as: 'b',
          cond: {
            $and: [
              { $eq: ['$$b.batchStatus', BATCH_STATUS.ACTIVE] },
              { $gt: ['$$b.availableQuantity', 0] },
              { $gt: ['$$b.expiryDate', now] },
            ],
          },
        },
      },
      expiredBatches: {
        $filter: {
          input: '$batches',
          as: 'b',
          cond: {
            $and: [
              { $gt: ['$$b.availableQuantity', 0] },
              {
                $or: [
                  { $eq: ['$$b.batchStatus', BATCH_STATUS.EXPIRED] },
                  { $lte: ['$$b.expiryDate', now] },
                ],
              },
            ],
          },
        },
      },
      expiringSoonBatches: {
        $filter: {
          input: '$batches',
          as: 'b',
          cond: {
            $and: [
              { $eq: ['$$b.batchStatus', BATCH_STATUS.ACTIVE] },
              { $gt: ['$$b.availableQuantity', 0] },
              { $gt: ['$$b.expiryDate', now] },
              { $lte: ['$$b.expiryDate', warningCutoff] },
            ],
          },
        },
      },
    },
  });

  pipeline.push({
    $addFields: {
      availableStock: { $sum: '$usableBatches.availableQuantity' },
      activeBatchCount: { $size: '$usableBatches' },
      totalBatchCount: { $size: '$batches' },
      expiredStock: { $sum: '$expiredBatches.availableQuantity' },
      expiringSoonStock: { $sum: '$expiringSoonBatches.availableQuantity' },
      nearestExpiryDate: { $min: '$usableBatches.expiryDate' },
      minSellingPrice: { $min: '$usableBatches.sellingPrice' },
      maxSellingPrice: { $max: '$usableBatches.sellingPrice' },
      inventoryValue: {
        $sum: {
          $map: {
            input: '$usableBatches',
            as: 'b',
            in: { $multiply: ['$$b.availableQuantity', '$$b.purchasePrice'] },
          },
        },
      },
    },
  });

  const postFilter = {};
  if (query.stockStatus === 'in_stock') {
    postFilter.availableStock = { $gt: 0 };
  } else if (query.stockStatus === 'out_of_stock') {
    postFilter.availableStock = { $lte: 0 };
  } else if (query.stockStatus === 'low_stock') {
    postFilter.$expr = {
      $and: [{ $gt: ['$availableStock', 0] }, { $lte: ['$availableStock', '$reorderLevel'] }],
    };
  } else if (query.stockStatus === 'expiring_soon') {
    postFilter.expiringSoonStock = { $gt: 0 };
  } else if (query.stockStatus === 'expired') {
    postFilter.expiredStock = { $gt: 0 };
  }

  if (query.minPrice !== undefined && query.minPrice !== '') {
    postFilter.minSellingPrice = { ...postFilter.minSellingPrice, $gte: Number(query.minPrice) };
  }
  if (query.maxPrice !== undefined && query.maxPrice !== '') {
    postFilter.maxSellingPrice = { ...postFilter.maxSellingPrice, $lte: Number(query.maxPrice) };
  }
  if (query.expiryBefore) {
    postFilter.nearestExpiryDate = { $lte: new Date(query.expiryBefore) };
  }

  if (Object.keys(postFilter).length > 0) {
    pipeline.push({ $match: postFilter });
  }

  const allowedSortFields = {
    medicineName: 'medicineName',
    availableStock: 'availableStock',
    nearestExpiryDate: 'nearestExpiryDate',
    createdAt: 'createdAt',
    minSellingPrice: 'minSellingPrice',
  };
  const resolvedSortField = allowedSortFields[sortBy] || 'medicineName';
  const dir = query.sortOrder === 'desc' ? -1 : query.sortOrder === 'asc' ? 1 : sortOrder;

  pipeline.push(
    {
      $project: {
        batches: 0,
        usableBatches: 0,
        expiredBatches: 0,
        expiringSoonBatches: 0,
      },
    },
    { $sort: { [resolvedSortField]: dir, _id: 1 } },
    {
      $facet: {
        items: [{ $skip: skip }, { $limit: limit }],
        totalCount: [{ $count: 'count' }],
      },
    }
  );

  const [result] = await Medicine.aggregate(pipeline);
  const items = result?.items || [];
  const total = result?.totalCount?.[0]?.count || 0;

  return buildPaginatedResponse(items, total, { page, limit });
}

export async function createMedicine(clinicId, actor, data, req) {
  const signature = buildMedicineSignature(data);
  const existing = await Medicine.findOne({ clinicId, normalizedSignature: signature });
  if (existing) {
    throw new ConflictError(
      `Medicine "${data.medicineName}" (${data.dosageForm}${data.strength ? ` ${data.strength}` : ''}) already exists`
    );
  }

  if (data.barcode) {
    const barcodeExists = await Medicine.findOne({ clinicId, barcode: data.barcode });
    if (barcodeExists) {
      throw new ConflictError(`Barcode ${data.barcode} is already assigned to ${barcodeExists.medicineName}`);
    }
  }

  const medicine = await Medicine.create({
    ...data,
    barcode: data.barcode || undefined,
    clinicId,
    normalizedSignature: signature,
    createdBy: actor._id,
    updatedBy: actor._id,
  });

  await recordAuditLog({
    clinicId,
    user: actor,
    action: 'MEDICINE_CREATE',
    module: 'MEDICINES',
    entityType: 'Medicine',
    entityId: medicine._id,
    description: `Created medicine ${medicine.medicineName} (${medicine.dosageForm} ${medicine.strength})`,
    newData: medicine.toObject(),
    req,
  });

  return medicine;
}

export async function getMedicineById(clinicId, medicineId) {
  const medicine = await Medicine.findOne({ _id: medicineId, clinicId }).lean();
  if (!medicine) throw new NotFoundError('Medicine not found');

  const now = new Date();
  const batches = await MedicineBatch.find({ clinicId, medicineId })
    .populate('supplierId', 'supplierName phone')
    .sort({ expiryDate: 1 })
    .lean();

  const usableBatches = batches.filter(
    (b) => b.batchStatus === BATCH_STATUS.ACTIVE && b.availableQuantity > 0 && new Date(b.expiryDate) > now
  );
  const availableStock = usableBatches.reduce((sum, b) => sum + b.availableQuantity, 0);
  const expiredStock = batches
    .filter((b) => (b.batchStatus === BATCH_STATUS.EXPIRED || new Date(b.expiryDate) <= now) && b.availableQuantity > 0)
    .reduce((sum, b) => sum + b.availableQuantity, 0);

  return {
    ...medicine,
    availableStock,
    expiredStock,
    usableBatchesCount: usableBatches.length,
    batches,
  };
}

export async function updateMedicine(clinicId, actor, medicineId, data, req) {
  const medicine = await Medicine.findOne({ _id: medicineId, clinicId });
  if (!medicine) throw new NotFoundError('Medicine not found');

  const previousData = medicine.toObject();

  const merged = {
    medicineName: data.medicineName ?? medicine.medicineName,
    dosageForm: data.dosageForm ?? medicine.dosageForm,
    strength: data.strength ?? medicine.strength,
    packSize: data.packSize ?? medicine.packSize,
    unit: data.unit ?? medicine.unit,
    brandName: data.brandName ?? medicine.brandName,
  };
  const newSignature = buildMedicineSignature(merged);

  const duplicate = await Medicine.findOne({
    clinicId,
    normalizedSignature: newSignature,
    _id: { $ne: medicineId },
  });
  if (duplicate) {
    throw new ConflictError('Another medicine with the exact same formulation already exists');
  }

  if (data.barcode) {
    const barcodeDup = await Medicine.findOne({
      clinicId,
      barcode: data.barcode,
      _id: { $ne: medicineId },
    });
    if (barcodeDup) {
      throw new ConflictError(`Barcode ${data.barcode} is already used by ${barcodeDup.medicineName}`);
    }
  }

  Object.assign(medicine, data);
  if (data.barcode === '') medicine.barcode = undefined;
  medicine.normalizedSignature = newSignature;
  medicine.updatedBy = actor._id;
  await medicine.save();

  await recordAuditLog({
    clinicId,
    user: actor,
    action: 'MEDICINE_UPDATE',
    module: 'MEDICINES',
    entityType: 'Medicine',
    entityId: medicine._id,
    description: `Updated medicine ${medicine.medicineName}`,
    previousData,
    newData: medicine.toObject(),
    req,
  });

  await syncStockNotificationsForMedicines(clinicId, [medicine._id]);
  return medicine;
}

export async function toggleMedicineActive(clinicId, actor, medicineId, isActive, req) {
  const medicine = await Medicine.findOne({ _id: medicineId, clinicId });
  if (!medicine) throw new NotFoundError('Medicine not found');

  medicine.isActive = Boolean(isActive);
  medicine.updatedBy = actor._id;
  await medicine.save();

  await recordAuditLog({
    clinicId,
    user: actor,
    action: medicine.isActive ? 'MEDICINE_ACTIVATE' : 'MEDICINE_DEACTIVATE',
    module: 'MEDICINES',
    entityType: 'Medicine',
    entityId: medicine._id,
    description: `${medicine.isActive ? 'Activated' : 'Deactivated'} medicine ${medicine.medicineName}`,
    req,
  });

  await syncStockNotificationsForMedicines(clinicId, [medicine._id]);
  return medicine;
}

export async function lookupByBarcode(clinicId, barcode) {
  const medicine = await Medicine.findOne({ clinicId, barcode: barcode.trim(), isActive: true }).lean();
  if (!medicine) throw new NotFoundError(`No active medicine found with barcode ${barcode}`);
  return getMedicineById(clinicId, medicine._id);
}

// Reusable availability endpoint for Billing and future Doctor/RX integration
export async function checkAvailability(clinicId, medicineId) {
  const medicine = await Medicine.findOne({ _id: medicineId, clinicId }).lean();
  if (!medicine) throw new NotFoundError('Medicine not found');

  const now = new Date();
  const eligibleBatches = await MedicineBatch.find({
    clinicId,
    medicineId,
    batchStatus: BATCH_STATUS.ACTIVE,
    availableQuantity: { $gt: 0 },
    expiryDate: { $gt: now },
  })
    .sort({ expiryDate: 1, createdAt: 1 })
    .lean();

  const totalAvailable = eligibleBatches.reduce((sum, b) => sum + b.availableQuantity, 0);

  return {
    medicineId: medicine._id,
    medicineName: medicine.medicineName,
    genericName: medicine.genericName,
    dosageForm: medicine.dosageForm,
    strength: medicine.strength,
    prescriptionRequired: medicine.prescriptionRequired,
    isActive: medicine.isActive,
    totalAvailable,
    suggestedFefoBatchId: eligibleBatches[0]?._id || null,
    eligibleBatches,
  };
}

export async function getMedicineFilterOptions(clinicId) {
  const [categories, dosageForms, manufacturers] = await Promise.all([
    Medicine.distinct('category', { clinicId }),
    Medicine.distinct('dosageForm', { clinicId }),
    Medicine.distinct('manufacturer', { clinicId }),
  ]);
  return {
    categories: categories.filter(Boolean).sort(),
    dosageForms: dosageForms.filter(Boolean).sort(),
    manufacturers: manufacturers.filter(Boolean).sort(),
  };
}
