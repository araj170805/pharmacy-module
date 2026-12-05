import { Purchase } from '../../models/Purchase.js';
import { Supplier } from '../../models/Supplier.js';
import { Medicine } from '../../models/Medicine.js';
import { MedicineBatch } from '../../models/MedicineBatch.js';
import { Payment } from '../../models/Payment.js';
import { PharmacySettings } from '../../models/PharmacySettings.js';
import {
  BATCH_STATUS,
  PAYMENT_STATUS,
  PURCHASE_STATUS,
  TRANSACTION_TYPES,
} from '../../constants/pharmacy.js';
import { ConflictError, NotFoundError, ValidationError } from '../../utils/errors.js';
import { buildPaginatedResponse, parsePagination } from '../../utils/pagination.js';
import { withTransaction } from '../../services/transactionService.js';
import { getNextSequenceNumber } from '../../services/invoiceNumberService.js';
import {
  createBatchWithInitialStock,
  deductBatchStock,
  increaseBatchStock,
} from '../../services/stockService.js';
import { recordAuditLog } from '../../services/auditLogService.js';
import { syncStockNotificationsForMedicines } from '../../services/notificationService.js';

function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

export async function listPurchases(clinicId, query = {}) {
  const { page, limit, skip } = parsePagination(query, { sortBy: 'purchaseDate' });
  const filter = { clinicId };

  if (query.supplierId) filter.supplierId = query.supplierId;
  if (query.purchaseStatus) filter.purchaseStatus = query.purchaseStatus;
  if (query.paymentStatus) filter.paymentStatus = query.paymentStatus;
  if (query.search) {
    const regex = new RegExp(query.search.trim(), 'i');
    filter.$or = [{ purchaseNumber: regex }, { supplierInvoiceNumber: regex }];
  }

  const [items, total] = await Promise.all([
    Purchase.find(filter)
      .populate('supplierId', 'supplierName phone gstin')
      .populate('createdBy', 'name')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Purchase.countDocuments(filter),
  ]);

  return buildPaginatedResponse(items, total, { page, limit });
}

export async function getPurchaseById(clinicId, purchaseId) {
  const purchase = await Purchase.findOne({ _id: purchaseId, clinicId })
    .populate('supplierId')
    .populate('items.medicineId', 'medicineName dosageForm strength unit')
    .populate('createdBy', 'name email')
    .populate('confirmedBy', 'name email')
    .lean();

  if (!purchase) throw new NotFoundError('Purchase not found');

  const payments = await Payment.find({ clinicId, purchaseId }).sort({ paymentDate: -1 }).lean();
  return { purchase, payments };
}

export async function createPurchase(clinicId, actor, data, req) {
  const supplier = await Supplier.findOne({ _id: data.supplierId, clinicId });
  if (!supplier) throw new NotFoundError('Supplier not found');

  const invUpper = data.supplierInvoiceNumber.trim().toUpperCase();
  const duplicateInv = await Purchase.findOne({
    clinicId,
    supplierId: supplier._id,
    supplierInvoiceNumber: invUpper,
  });
  if (duplicateInv) {
    throw new ConflictError(
      `Supplier invoice "${invUpper}" already exists for ${supplier.supplierName}`
    );
  }

  const settings = await PharmacySettings.findOne({ clinicId }).lean();
  const prefix = settings?.purchasePrefix || 'PO';

  const computedItems = [];
  let subtotal = 0;
  let totalItemTax = 0;

  for (const item of data.items) {
    const medicine = await Medicine.findOne({ _id: item.medicineId, clinicId }).lean();
    if (!medicine) throw new NotFoundError(`Medicine ${item.medicineId} not found`);

    const expDate = new Date(item.expiryDate);
    if (Number.isNaN(expDate.getTime())) {
      throw new ValidationError(`Invalid expiry date for ${medicine.medicineName}`);
    }
    if (item.manufacturingDate) {
      const mfgDate = new Date(item.manufacturingDate);
      if (Number.isNaN(mfgDate.getTime()) || mfgDate >= expDate) {
        throw new ValidationError(
          `Manufacturing date must be before expiry date for ${medicine.medicineName}`
        );
      }
    }

    const baseLine = item.quantity * item.purchasePrice;
    const itemDiscount = round2(baseLine * ((item.discountPercent || 0) / 100));
    const taxable = round2(baseLine - itemDiscount);
    const taxRate = item.taxRate ?? medicine.gstRate ?? 0;
    const taxAmount = round2(taxable * (taxRate / 100));
    const lineTotal = round2(taxable + taxAmount);

    subtotal = round2(subtotal + taxable);
    totalItemTax = round2(totalItemTax + taxAmount);

    computedItems.push({
      medicineId: medicine._id,
      medicineName: medicine.medicineName,
      batchNumber: item.batchNumber.trim().toUpperCase(),
      manufacturingDate: item.manufacturingDate ? new Date(item.manufacturingDate) : undefined,
      expiryDate: expDate,
      quantity: item.quantity,
      freeQuantity: item.freeQuantity || 0,
      purchasePrice: item.purchasePrice,
      sellingPrice: item.sellingPrice,
      mrp: item.mrp ?? item.sellingPrice,
      discountPercent: item.discountPercent || 0,
      taxRate,
      taxAmount,
      lineTotal,
    });
  }

  const invoiceDiscount = round2(data.discount || 0);
  if (invoiceDiscount > subtotal) {
    throw new ValidationError('Invoice discount cannot exceed subtotal');
  }

  const grandTotal = round2(subtotal - invoiceDiscount + totalItemTax);
  const paidAmount = round2(Math.min(data.paidAmount || 0, grandTotal));
  const dueAmount = round2(grandTotal - paidAmount);

  let paymentStatus = PAYMENT_STATUS.UNPAID;
  if (dueAmount === 0 && grandTotal > 0) paymentStatus = PAYMENT_STATUS.PAID;
  else if (paidAmount > 0) paymentStatus = PAYMENT_STATUS.PARTIAL;

  const purchase = await withTransaction(async (session) => {
    const purchaseNumber = await getNextSequenceNumber(clinicId, 'PURCHASE', prefix, session);

    const [created] = await Purchase.create(
      [
        {
          clinicId,
          purchaseNumber,
          supplierId: supplier._id,
          supplierInvoiceNumber: invUpper,
          purchaseDate: data.purchaseDate ? new Date(data.purchaseDate) : new Date(),
          dueDate: data.dueDate ? new Date(data.dueDate) : undefined,
          items: computedItems,
          subtotal,
          discount: invoiceDiscount,
          taxAmount: totalItemTax,
          grandTotal,
          paidAmount,
          dueAmount,
          paymentStatus,
          purchaseStatus: PURCHASE_STATUS.DRAFT,
          notes: data.notes || '',
          createdBy: actor._id,
        },
      ],
      { session: session || undefined }
    );

    if (data.confirmImmediately) {
      return confirmPurchaseInternal(
        clinicId,
        actor,
        created._id,
        {
          paymentMethod: data.paymentMethod,
          transactionReference: data.transactionReference,
        },
        req,
        session
      );
    }

    await recordAuditLog(
      {
        clinicId,
        user: actor,
        action: 'PURCHASE_DRAFT_CREATE',
        module: 'PURCHASES',
        entityType: 'Purchase',
        entityId: created._id,
        description: `Created draft purchase ${purchaseNumber} for supplier ${supplier.supplierName}`,
        req,
      },
      session
    );

    return created;
  });

  if (data.confirmImmediately && purchase?.items?.length) {
    await syncStockNotificationsForMedicines(
      clinicId,
      purchase.items.map((i) => i.medicineId)
    );
  }

  return purchase;
}

async function confirmPurchaseInternal(
  clinicId,
  actor,
  purchaseId,
  paymentMeta = {},
  req = null,
  externalSession = null
) {
  const run = async (session) => {
    const purchase = await Purchase.findOneAndUpdate(
      { _id: purchaseId, clinicId, purchaseStatus: PURCHASE_STATUS.DRAFT },
      {
        $set: {
          purchaseStatus: PURCHASE_STATUS.CONFIRMED,
          confirmedAt: new Date(),
          confirmedBy: actor._id,
        },
      },
      { new: true, session: session || undefined }
    );

    if (!purchase) {
      const existing = await Purchase.findOne({ _id: purchaseId, clinicId }).session(
        session || null
      );
      if (!existing) throw new NotFoundError('Purchase not found');
      if (existing.purchaseStatus === PURCHASE_STATUS.CONFIRMED) {
        throw new ConflictError(`Purchase ${existing.purchaseNumber} is already confirmed`);
      }
      throw new ValidationError(
        `Purchase ${existing.purchaseNumber} cannot be confirmed from status ${existing.purchaseStatus}`
      );
    }

    for (const item of purchase.items) {
      const totalUnits = item.quantity + (item.freeQuantity || 0);
      const existingBatch = await MedicineBatch.findOne({
        clinicId,
        medicineId: item.medicineId,
        batchNumber: item.batchNumber,
      }).session(session || null);

      if (existingBatch) {
        await increaseBatchStock({
          clinicId,
          batchId: existingBatch._id,
          quantity: totalUnits,
          transactionType: TRANSACTION_TYPES.PURCHASE,
          unitCost: item.purchasePrice,
          referenceType: 'PURCHASE',
          referenceId: purchase._id,
          referenceNumber: purchase.purchaseNumber,
          description: `Purchase ${purchase.purchaseNumber} added ${totalUnits} units to batch ${item.batchNumber}`,
          performedBy: actor._id,
          session,
        });
        existingBatch.quantityReceived += totalUnits;
        existingBatch.purchasePrice = item.purchasePrice;
        existingBatch.sellingPrice = item.sellingPrice;
        await existingBatch.save({ session: session || undefined });
        item.batchId = existingBatch._id;
      } else {
        const createdBatch = await createBatchWithInitialStock({
          clinicId,
          medicineId: item.medicineId,
          batchNumber: item.batchNumber,
          manufacturingDate: item.manufacturingDate,
          expiryDate: item.expiryDate,
          quantityReceived: totalUnits,
          purchasePrice: item.purchasePrice,
          sellingPrice: item.sellingPrice,
          mrp: item.mrp ?? item.sellingPrice,
          gstRate: item.taxRate,
          supplierId: purchase.supplierId,
          purchaseId: purchase._id,
          transactionType: TRANSACTION_TYPES.PURCHASE,
          referenceType: 'PURCHASE',
          referenceId: purchase._id,
          referenceNumber: purchase.purchaseNumber,
          description: `Purchase ${purchase.purchaseNumber} created batch ${item.batchNumber} (${totalUnits} units)`,
          performedBy: actor._id,
          session,
        });
        item.batchId = createdBatch._id;
      }
    }

    await purchase.save({ session: session || undefined });

    if (purchase.dueAmount > 0) {
      await Supplier.updateOne(
        { _id: purchase.supplierId, clinicId },
        { $inc: { outstandingBalance: purchase.dueAmount } },
        { session: session || undefined }
      );
    }

    if (purchase.paidAmount > 0) {
      const paymentNumber = await getNextSequenceNumber(clinicId, 'PAYMENT', 'PAY', session);
      await Payment.create(
        [
          {
            clinicId,
            paymentNumber,
            referenceType: 'PURCHASE',
            purchaseId: purchase._id,
            amount: purchase.paidAmount,
            paymentMethod: paymentMeta.paymentMethod || 'BANK_TRANSFER',
            transactionReference: paymentMeta.transactionReference || '',
            paymentDate: new Date(),
            paymentStatus: PAYMENT_STATUS.COMPLETED,
            notes: `Initial payment for purchase ${purchase.purchaseNumber}`,
            receivedBy: actor._id,
          },
        ],
        { session: session || undefined }
      );
    }

    await recordAuditLog(
      {
        clinicId,
        user: actor,
        action: 'PURCHASE_CONFIRM',
        module: 'PURCHASES',
        entityType: 'Purchase',
        entityId: purchase._id,
        description: `Confirmed purchase ${purchase.purchaseNumber} (Total: ${purchase.grandTotal})`,
        req,
      },
      session
    );

    return purchase;
  };

  let confirmedPurchase;
  if (externalSession) {
    confirmedPurchase = await run(externalSession);
  } else {
    confirmedPurchase = await withTransaction(run);
    await syncStockNotificationsForMedicines(
      clinicId,
      confirmedPurchase.items.map((i) => i.medicineId)
    );
  }
  return confirmedPurchase;
}

export async function confirmPurchase(clinicId, actor, purchaseId, body, req) {
  return confirmPurchaseInternal(clinicId, actor, purchaseId, body, req);
}

export async function cancelPurchase(clinicId, actor, purchaseId, reason, req) {
  const cancelled = await withTransaction(async (session) => {
    const purchase = await Purchase.findOne({ _id: purchaseId, clinicId }).session(session || null);
    if (!purchase) throw new NotFoundError('Purchase not found');

    if (purchase.purchaseStatus === PURCHASE_STATUS.CANCELLED) {
      throw new ConflictError('Purchase is already cancelled');
    }

    if (purchase.purchaseStatus === PURCHASE_STATUS.CONFIRMED) {
      for (const item of purchase.items) {
        const totalUnits = item.quantity + (item.freeQuantity || 0);
        if (!item.batchId) continue;

        const batch = await MedicineBatch.findOne({ _id: item.batchId, clinicId }).session(
          session || null
        );
        if (!batch || batch.availableQuantity < totalUnits) {
          throw new ValidationError(
            `Cannot cancel confirmed purchase ${purchase.purchaseNumber}: stock from batch ${item.batchNumber} has already been consumed`
          );
        }

        await deductBatchStock({
          clinicId,
          batchId: batch._id,
          quantity: totalUnits,
          transactionType: TRANSACTION_TYPES.PURCHASE_RETURN,
          referenceType: 'PURCHASE_CANCEL',
          referenceId: purchase._id,
          referenceNumber: purchase.purchaseNumber,
          description: `Purchase cancellation ${purchase.purchaseNumber}: ${reason}`,
          performedBy: actor._id,
          allowNonActive: true,
          session,
        });
      }

      if (purchase.dueAmount > 0) {
        await Supplier.updateOne(
          { _id: purchase.supplierId, clinicId },
          { $inc: { outstandingBalance: -purchase.dueAmount } },
          { session: session || undefined }
        );
      }
    }

    purchase.purchaseStatus = PURCHASE_STATUS.CANCELLED;
    purchase.cancelledAt = new Date();
    purchase.cancelledBy = actor._id;
    purchase.cancellationReason = reason;
    await purchase.save({ session: session || undefined });

    await recordAuditLog(
      {
        clinicId,
        user: actor,
        action: 'PURCHASE_CANCEL',
        module: 'PURCHASES',
        entityType: 'Purchase',
        entityId: purchase._id,
        description: `Cancelled purchase ${purchase.purchaseNumber}: ${reason}`,
        req,
      },
      session
    );

    return purchase;
  });

  if (cancelled?.items?.length) {
    await syncStockNotificationsForMedicines(
      clinicId,
      cancelled.items.map((i) => i.medicineId)
    );
  }

  return cancelled;
}
