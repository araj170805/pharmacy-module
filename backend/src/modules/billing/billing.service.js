import { Medicine } from '../../models/Medicine.js';
import { Sale } from '../../models/Sale.js';
import { SaleItem } from '../../models/SaleItem.js';
import { Payment } from '../../models/Payment.js';
import { PharmacySettings } from '../../models/PharmacySettings.js';
import { Clinic } from '../../models/Clinic.js';
import {
  PAYMENT_STATUS,
  SALE_STATUS,
  TRANSACTION_TYPES,
} from '../../constants/pharmacy.js';
import { PERMISSIONS, ROLES } from '../../constants/roles.js';
import { ForbiddenError, NotFoundError, ValidationError } from '../../utils/errors.js';
import { buildPaginatedResponse, parsePagination } from '../../utils/pagination.js';
import { withTransaction } from '../../services/transactionService.js';
import { allocateFefoBatches } from '../../services/fefoService.js';
import { deductBatchStock } from '../../services/stockService.js';
import { getNextSequenceNumber } from '../../services/invoiceNumberService.js';
import { recordAuditLog } from '../../services/auditLogService.js';
import { generateInvoicePdfBuffer } from '../../services/pdfInvoiceService.js';
import { syncStockNotificationsForMedicines } from '../../services/notificationService.js';

function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

async function calculateLineAllocations(clinicId, items, discountPercent = 0, settings, session = null) {
  const taxEnabled = settings?.taxEnabled !== false;
  const taxInclusive = Boolean(settings?.taxInclusivePricing);
  const allowOverride = settings?.allowBatchOverrideWithReason !== false;
  const maxDiscount = settings?.maxDiscountPercent ?? 25;

  if (discountPercent > maxDiscount) {
    throw new ValidationError(`Discount cannot exceed maximum allowed ${maxDiscount}%`);
  }

  // Merge duplicate medicine requests without override, or process line by line safely
  const allocationLines = [];
  let subtotal = 0;
  let totalTax = 0;

  for (const item of items) {
    const medicine = await Medicine.findOne({ _id: item.medicineId, clinicId }).session(
      session || null
    );
    if (!medicine) throw new NotFoundError(`Medicine ${item.medicineId} not found`);
    if (!medicine.isActive) {
      throw new ValidationError(`Medicine "${medicine.medicineName}" is inactive and cannot be billed`);
    }

    const { allocations, suggestedBatchId } = await allocateFefoBatches({
      clinicId,
      medicineId: medicine._id,
      requestedQuantity: item.quantity,
      overrideBatchId: item.overrideBatchId || null,
      overrideReason: item.overrideReason || '',
      allowOverride,
      session,
    });

    for (const alloc of allocations) {
      const unitPrice = alloc.batch.sellingPrice;
      const taxRate = taxEnabled ? alloc.batch.gstRate ?? medicine.gstRate ?? 0 : 0;
      const grossLine = round2(alloc.quantity * unitPrice);

      let lineBase;
      let lineTax;
      if (taxInclusive && taxRate > 0) {
        lineBase = round2(grossLine / (1 + taxRate / 100));
        lineTax = round2(grossLine - lineBase);
      } else {
        lineBase = grossLine;
        lineTax = 0; // Calculated after discount below
      }

      subtotal = round2(subtotal + lineBase);

      allocationLines.push({
        medicine,
        batch: alloc.batch,
        suggestedBatchId,
        quantity: alloc.quantity,
        unitPrice,
        purchasePriceSnapshot: alloc.batch.purchasePrice,
        taxRate,
        lineBase,
        wasFefoSuggested: alloc.wasFefoSuggested,
        batchOverrideReason: alloc.batchOverrideReason,
      });
    }
  }

  const discountAmount = round2(subtotal * (discountPercent / 100));

  const finalizedItems = allocationLines.map((line) => {
    const itemDiscount =
      subtotal > 0 ? round2((line.lineBase / subtotal) * discountAmount) : 0;
    const taxableAmount = round2(line.lineBase - itemDiscount);
    const taxAmount = taxEnabled ? round2(taxableAmount * (line.taxRate / 100)) : 0;
    const lineTotal = round2(taxableAmount + taxAmount);
    totalTax = round2(totalTax + taxAmount);

    return {
      medicineId: line.medicine._id,
      medicineName: line.medicine.medicineName,
      dosageForm: line.medicine.dosageForm,
      strength: line.medicine.strength,
      batchId: line.batch._id,
      batchNumber: line.batch.batchNumber,
      expiryDateSnapshot: line.batch.expiryDate,
      availableInBatch: line.batch.availableQuantity,
      suggestedBatchId: line.suggestedBatchId,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      purchasePriceSnapshot: line.purchasePriceSnapshot,
      discount: itemDiscount,
      taxRate: line.taxRate,
      taxAmount,
      lineTotal,
      wasFefoSuggested: line.wasFefoSuggested,
      batchOverrideReason: line.batchOverrideReason,
    };
  });

  const grandTotal = round2(subtotal - discountAmount + totalTax);

  return {
    items: finalizedItems,
    subtotal,
    discount: discountAmount,
    discountPercent,
    taxAmount: totalTax,
    grandTotal,
  };
}

export async function previewFefoBilling(clinicId, data) {
  const settings = await PharmacySettings.findOne({ clinicId }).lean();
  return calculateLineAllocations(clinicId, data.items, data.discountPercent || 0, settings);
}

export async function createSale(clinicId, actor, actorPermissions, data, req) {
  if (data.idempotencyKey) {
    const existingSale = await Sale.findOne({
      clinicId,
      idempotencyKey: data.idempotencyKey,
    }).populate('items');
    if (existingSale) {
      return { sale: existingSale, idempotentReplay: true };
    }
  }

  const hasOverride = data.items.some((i) => Boolean(i.overrideBatchId));
  if (
    hasOverride &&
    actor.role !== ROLES.SUPER_ADMIN &&
    !actorPermissions.has(PERMISSIONS.BILLING_OVERRIDE_BATCH)
  ) {
    throw new ForbiddenError('You do not have permission to override FEFO batch suggestions');
  }

  if (
    (data.discountPercent || 0) > 0 &&
    actor.role !== ROLES.SUPER_ADMIN &&
    !actorPermissions.has(PERMISSIONS.BILLING_DISCOUNT)
  ) {
    throw new ForbiddenError('You do not have permission to apply discounts');
  }

  const settings = await PharmacySettings.findOne({ clinicId }).lean();
  const invoicePrefix = settings?.invoicePrefix || 'INV';

  const result = await withTransaction(async (session) => {
    if (data.idempotencyKey) {
      const existingInTx = await Sale.findOne({
        clinicId,
        idempotencyKey: data.idempotencyKey,
      })
        .populate('items')
        .session(session || null);
      if (existingInTx) {
        return { sale: existingInTx, idempotentReplay: true };
      }
    }

    const computed = await calculateLineAllocations(
      clinicId,
      data.items,
      data.discountPercent || 0,
      settings,
      session
    );

    const requestedPaid = data.paidAmount ?? computed.grandTotal;
    if (requestedPaid < 0) {
      throw new ValidationError('Paid amount cannot be negative');
    }
    if (requestedPaid > computed.grandTotal + 0.01) {
      throw new ValidationError(
        `Paid amount (${requestedPaid}) cannot exceed grand total (${computed.grandTotal})`
      );
    }

    const paidAmount = round2(Math.min(requestedPaid, computed.grandTotal));
    const dueAmount = round2(Math.max(0, computed.grandTotal - paidAmount));

    let paymentStatus = PAYMENT_STATUS.UNPAID;
    if (dueAmount === 0) paymentStatus = PAYMENT_STATUS.PAID;
    else if (paidAmount > 0) paymentStatus = PAYMENT_STATUS.PARTIAL;

    const invoiceNumber = await getNextSequenceNumber(clinicId, 'SALE', invoicePrefix, session);

    const [sale] = await Sale.create(
      [
        {
          clinicId,
          invoiceNumber,
          idempotencyKey: data.idempotencyKey || undefined,
          customerName: data.customerName || 'Walk-in Customer',
          customerPhone: data.customerPhone || '',
          customerId: data.customerId || null,
          prescriptionId: data.prescriptionId || null,
          items: [],
          subtotal: computed.subtotal,
          discount: computed.discount,
          discountPercent: computed.discountPercent,
          taxAmount: computed.taxAmount,
          grandTotal: computed.grandTotal,
          paidAmount,
          dueAmount,
          paymentMethod: data.paymentMethod,
          paymentStatus,
          saleStatus: SALE_STATUS.COMPLETED,
          notes: data.notes || '',
          createdBy: actor._id,
        },
      ],
      { session: session || undefined }
    );

    const createdItemIds = [];
    for (const line of computed.items) {
      await deductBatchStock({
        clinicId,
        batchId: line.batchId,
        quantity: line.quantity,
        transactionType: TRANSACTION_TYPES.SALE,
        referenceType: 'SALE',
        referenceId: sale._id,
        referenceNumber: invoiceNumber,
        description: `Sale ${invoiceNumber}: ${line.quantity} x ${line.medicineName} (Batch ${line.batchNumber})`,
        performedBy: actor._id,
        session,
      });

      const [saleItem] = await SaleItem.create(
        [
          {
            clinicId,
            saleId: sale._id,
            medicineId: line.medicineId,
            batchId: line.batchId,
            medicineName: line.medicineName,
            batchNumber: line.batchNumber,
            expiryDateSnapshot: line.expiryDateSnapshot,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            purchasePriceSnapshot: line.purchasePriceSnapshot,
            discount: line.discount,
            taxRate: line.taxRate,
            taxAmount: line.taxAmount,
            lineTotal: line.lineTotal,
            wasFefoSuggested: line.wasFefoSuggested,
            batchOverrideReason: line.batchOverrideReason,
          },
        ],
        { session: session || undefined }
      );

      createdItemIds.push(saleItem._id);
    }

    sale.items = createdItemIds;
    await sale.save({ session: session || undefined });

    if (paidAmount > 0) {
      const paymentNumber = await getNextSequenceNumber(clinicId, 'PAYMENT', 'PAY', session);
      await Payment.create(
        [
          {
            clinicId,
            paymentNumber,
            referenceType: 'SALE',
            saleId: sale._id,
            amount: paidAmount,
            paymentMethod: data.paymentMethod,
            customMethodName: data.customMethodName || '',
            transactionReference: data.transactionReference || '',
            paymentDate: new Date(),
            paymentStatus: PAYMENT_STATUS.COMPLETED,
            notes: `Payment for invoice ${invoiceNumber}`,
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
        action: 'SALE_CREATE',
        module: 'BILLING',
        entityType: 'Sale',
        entityId: sale._id,
        description: `Generated invoice ${invoiceNumber} for ${sale.customerName} (Total: ${sale.grandTotal}, Paid: ${sale.paidAmount})`,
        newData: {
          invoiceNumber,
          grandTotal: sale.grandTotal,
          paidAmount: sale.paidAmount,
          itemCount: createdItemIds.length,
        },
        req,
      },
      session
    );

    const populated = await Sale.findById(sale._id)
      .populate('items')
      .populate('createdBy', 'name role')
      .session(session || null);

    return { sale: populated, idempotentReplay: false };
  });

  if (!result.idempotentReplay && result.sale?.items?.length) {
    await syncStockNotificationsForMedicines(
      clinicId,
      result.sale.items.map((item) => item.medicineId)
    );
  }

  return result;
}

export async function listSales(clinicId, query = {}) {
  const { page, limit, skip } = parsePagination(query);
  const filter = { clinicId };

  if (query.paymentStatus) filter.paymentStatus = query.paymentStatus;
  if (query.saleStatus) filter.saleStatus = query.saleStatus;
  if (query.paymentMethod) filter.paymentMethod = query.paymentMethod;
  if (query.search) {
    const regex = new RegExp(query.search.trim(), 'i');
    filter.$or = [
      { invoiceNumber: regex },
      { customerName: regex },
      { customerPhone: regex },
    ];
  }
  if (query.startDate || query.endDate) {
    filter.createdAt = {};
    if (query.startDate) filter.createdAt.$gte = new Date(query.startDate);
    if (query.endDate) {
      const end = new Date(query.endDate);
      end.setHours(23, 59, 59, 999);
      filter.createdAt.$lte = end;
    }
  }

  const [items, total] = await Promise.all([
    Sale.find(filter)
      .populate('createdBy', 'name')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Sale.countDocuments(filter),
  ]);

  return buildPaginatedResponse(items, total, { page, limit });
}

export async function getSaleDetails(clinicId, saleId) {
  const sale = await Sale.findOne({ _id: saleId, clinicId })
    .populate({
      path: 'items',
      populate: { path: 'medicineId', select: 'medicineName genericName dosageForm strength unit' },
    })
    .populate('createdBy', 'name email role')
    .lean();

  if (!sale) throw new NotFoundError('Invoice not found');

  const payments = await Payment.find({ clinicId, saleId })
    .populate('receivedBy', 'name')
    .sort({ paymentDate: -1 })
    .lean();

  return { sale, payments };
}

export async function buildInvoicePdf(clinicId, saleId) {
  const sale = await Sale.findOne({ _id: saleId, clinicId }).lean();
  if (!sale) throw new NotFoundError('Invoice not found');

  const [items, settings, clinic] = await Promise.all([
    SaleItem.find({ clinicId, saleId }).lean(),
    PharmacySettings.findOne({ clinicId }).lean(),
    Clinic.findById(clinicId).lean(),
  ]);

  const buffer = await generateInvoicePdfBuffer({ sale, items, settings, clinic });
  return { buffer, invoiceNumber: sale.invoiceNumber };
}
