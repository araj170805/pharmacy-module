import { Sale } from '../../models/Sale.js';
import { SaleItem } from '../../models/SaleItem.js';
import { SalesReturn } from '../../models/SalesReturn.js';
import { MedicineBatch } from '../../models/MedicineBatch.js';
import { Payment } from '../../models/Payment.js';
import { PharmacySettings } from '../../models/PharmacySettings.js';
import {
  BATCH_STATUS,
  PAYMENT_STATUS,
  SALE_STATUS,
  TRANSACTION_TYPES,
} from '../../constants/pharmacy.js';
import { NotFoundError, ValidationError } from '../../utils/errors.js';
import { buildPaginatedResponse, parsePagination } from '../../utils/pagination.js';
import { withTransaction } from '../../services/transactionService.js';
import { getNextSequenceNumber } from '../../services/invoiceNumberService.js';
import { increaseBatchStock } from '../../services/stockService.js';
import { recordAuditLog } from '../../services/auditLogService.js';
import { syncStockNotificationsForMedicines } from '../../services/notificationService.js';

function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

export async function listSalesReturns(clinicId, query = {}) {
  const { page, limit, skip } = parsePagination(query, { sortBy: 'returnDate' });
  const filter = { clinicId };
  if (query.saleId) filter.saleId = query.saleId;
  if (query.search) {
    const regex = new RegExp(query.search.trim(), 'i');
    filter.$or = [{ returnNumber: regex }, { invoiceNumber: regex }, { returnReason: regex }];
  }

  const [items, total] = await Promise.all([
    SalesReturn.find(filter)
      .populate('saleId', 'invoiceNumber customerName customerPhone')
      .populate('processedBy', 'name role')
      .sort({ returnDate: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    SalesReturn.countDocuments(filter),
  ]);

  return buildPaginatedResponse(items, total, { page, limit });
}

export async function processSalesReturn(clinicId, actor, data, req) {
  const settings = await PharmacySettings.findOne({ clinicId }).lean();
  const returnWindowDays = settings?.returnWindowDays ?? 15;
  const returnPrefix = settings?.returnPrefix || 'RET';

  const salesReturn = await withTransaction(async (session) => {
    const sale = await Sale.findOne({ _id: data.saleId, clinicId }).session(session || null);
    if (!sale) throw new NotFoundError('Original invoice not found');

    const now = new Date();
    const ageDays = (now - new Date(sale.createdAt)) / (1000 * 60 * 60 * 24);
    if (returnWindowDays > 0 && ageDays > returnWindowDays) {
      throw new ValidationError(
        `Return window of ${returnWindowDays} days has expired for invoice ${sale.invoiceNumber}`
      );
    }

    const returnNumber = await getNextSequenceNumber(clinicId, 'SALES_RETURN', returnPrefix, session);
    const processedItems = [];
    let totalRefundAmount = 0;

    for (const reqItem of data.items) {
      const saleItem = await SaleItem.findOne({
        _id: reqItem.saleItemId,
        saleId: sale._id,
        clinicId,
      }).session(session || null);

      if (!saleItem) {
        throw new NotFoundError(`Sale item ${reqItem.saleItemId} not found on this invoice`);
      }

      const remainingReturnable = saleItem.quantity - saleItem.returnedQuantity;
      if (reqItem.returnQuantity > remainingReturnable) {
        throw new ValidationError(
          `Cannot return ${reqItem.returnQuantity} of ${saleItem.medicineName}. Remaining returnable: ${remainingReturnable}`
        );
      }

      const batch = await MedicineBatch.findOne({
        _id: saleItem.batchId,
        clinicId,
      }).session(session || null);

      const perUnitTotal = round2(saleItem.lineTotal / saleItem.quantity);
      const perUnitTax = round2(saleItem.taxAmount / saleItem.quantity);
      const refundAmount = round2(perUnitTotal * reqItem.returnQuantity);
      const taxAmount = round2(perUnitTax * reqItem.returnQuantity);

      totalRefundAmount = round2(totalRefundAmount + refundAmount);

      let restockEligible = true;
      let restockDeniedReason = '';

      if (!reqItem.packageIntact) {
        restockEligible = false;
        restockDeniedReason = 'Package is opened or damaged';
      } else if (!reqItem.batchVerified) {
        restockEligible = false;
        restockDeniedReason = 'Batch identity could not be verified';
      } else if (!reqItem.expiryVerified || !batch || new Date(batch.expiryDate) <= now) {
        restockEligible = false;
        restockDeniedReason = 'Medicine batch is expired or expiry check failed';
      } else if (
        batch.batchStatus === BATCH_STATUS.DAMAGED ||
        batch.batchStatus === BATCH_STATUS.BLOCKED ||
        batch.batchStatus === BATCH_STATUS.EXPIRED
      ) {
        restockEligible = false;
        restockDeniedReason = `Batch status is ${batch.batchStatus}`;
      }

      let restockedQuantity = 0;
      if (restockEligible) {
        await increaseBatchStock({
          clinicId,
          batchId: batch._id,
          quantity: reqItem.returnQuantity,
          transactionType: TRANSACTION_TYPES.SALE_RETURN,
          referenceType: 'SALES_RETURN',
          referenceNumber: returnNumber,
          description: `Sales return ${returnNumber} from invoice ${sale.invoiceNumber}: restocked ${reqItem.returnQuantity} units`,
          performedBy: actor._id,
          session,
        });
        restockedQuantity = reqItem.returnQuantity;
      }

      saleItem.returnedQuantity += reqItem.returnQuantity;
      await saleItem.save({ session: session || undefined });

      processedItems.push({
        saleItemId: saleItem._id,
        medicineId: saleItem.medicineId,
        batchId: saleItem.batchId,
        medicineName: saleItem.medicineName,
        batchNumber: saleItem.batchNumber,
        returnQuantity: reqItem.returnQuantity,
        unitPrice: saleItem.unitPrice,
        taxAmount,
        refundAmount,
        packageIntact: reqItem.packageIntact,
        batchVerified: reqItem.batchVerified,
        expiryVerified: reqItem.expiryVerified,
        restockEligible,
        restockedQuantity,
        restockDeniedReason,
      });
    }

    const [salesReturn] = await SalesReturn.create(
      [
        {
          clinicId,
          returnNumber,
          saleId: sale._id,
          invoiceNumber: sale.invoiceNumber,
          items: processedItems,
          totalRefundAmount,
          refundMethod: data.refundMethod,
          returnReason: data.returnReason,
          returnDate: now,
          processedBy: actor._id,
        },
      ],
      { session: session || undefined }
    );

    const allSaleItems = await SaleItem.find({ saleId: sale._id, clinicId }).session(
      session || null
    );
    const fullyReturned = allSaleItems.every((i) => i.returnedQuantity >= i.quantity);
    sale.saleStatus = fullyReturned ? SALE_STATUS.RETURNED : SALE_STATUS.PARTIAL_RETURN;

    if (sale.dueAmount > 0) {
      const dueReduction = round2(Math.min(sale.dueAmount, totalRefundAmount));
      sale.dueAmount = round2(sale.dueAmount - dueReduction);
      if (sale.dueAmount === 0 && sale.paidAmount > 0) {
        sale.paymentStatus = PAYMENT_STATUS.PAID;
      }
    }
    await sale.save({ session: session || undefined });

    if (totalRefundAmount > 0) {
      const paymentNumber = await getNextSequenceNumber(clinicId, 'PAYMENT', 'PAY', session);
      await Payment.create(
        [
          {
            clinicId,
            paymentNumber,
            referenceType: 'SALE_RETURN',
            saleId: sale._id,
            salesReturnId: salesReturn._id,
            amount: totalRefundAmount,
            paymentMethod: data.refundMethod,
            paymentDate: now,
            paymentStatus: PAYMENT_STATUS.REFUNDED,
            notes: `Refund for return ${returnNumber} (Invoice ${sale.invoiceNumber})`,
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
        action: 'SALES_RETURN_PROCESS',
        module: 'RETURNS',
        entityType: 'SalesReturn',
        entityId: salesReturn._id,
        description: `Processed return ${returnNumber} for invoice ${sale.invoiceNumber} (Refund: ${totalRefundAmount})`,
        newData: {
          returnNumber,
          totalRefundAmount,
          restockedItems: processedItems.filter((i) => i.restockEligible).length,
          nonRestockedItems: processedItems.filter((i) => !i.restockEligible).length,
        },
        req,
      },
      session
    );

    return salesReturn;
  });

  if (salesReturn?.items?.length) {
    await syncStockNotificationsForMedicines(
      clinicId,
      salesReturn.items.map((i) => i.medicineId)
    );
  }

  return salesReturn;
}
