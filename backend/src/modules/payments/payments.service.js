import { Payment } from '../../models/Payment.js';
import { Sale } from '../../models/Sale.js';
import { Purchase } from '../../models/Purchase.js';
import { Supplier } from '../../models/Supplier.js';
import { PAYMENT_STATUS } from '../../constants/pharmacy.js';
import { NotFoundError, ValidationError } from '../../utils/errors.js';
import { buildPaginatedResponse, parsePagination } from '../../utils/pagination.js';
import { withTransaction } from '../../services/transactionService.js';
import { getNextSequenceNumber } from '../../services/invoiceNumberService.js';
import { recordAuditLog } from '../../services/auditLogService.js';

function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

export async function listPayments(clinicId, query = {}) {
  const { page, limit, skip } = parsePagination(query, { sortBy: 'paymentDate' });
  const filter = { clinicId };

  if (query.referenceType) filter.referenceType = query.referenceType;
  if (query.paymentMethod) filter.paymentMethod = query.paymentMethod;
  if (query.paymentStatus) filter.paymentStatus = query.paymentStatus;
  if (query.saleId) filter.saleId = query.saleId;
  if (query.purchaseId) filter.purchaseId = query.purchaseId;
  if (query.search) {
    const regex = new RegExp(query.search.trim(), 'i');
    filter.$or = [{ paymentNumber: regex }, { transactionReference: regex }];
  }

  const [items, total] = await Promise.all([
    Payment.find(filter)
      .populate('saleId', 'invoiceNumber customerName')
      .populate('purchaseId', 'purchaseNumber supplierInvoiceNumber')
      .populate('receivedBy', 'name')
      .sort({ paymentDate: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Payment.countDocuments(filter),
  ]);

  return buildPaginatedResponse(items, total, { page, limit });
}

export async function recordPayment(clinicId, actor, data, req) {
  if (data.idempotencyKey) {
    const existing = await Payment.findOne({ clinicId, idempotencyKey: data.idempotencyKey });
    if (existing) return existing;
  }

  return withTransaction(async (session) => {
    const paymentNumber = await getNextSequenceNumber(clinicId, 'PAYMENT', 'PAY', session);

    if (data.referenceType === 'SALE') {
      const sale = await Sale.findOne({ _id: data.referenceId, clinicId }).session(session || null);
      if (!sale) throw new NotFoundError('Invoice not found');
      if (sale.dueAmount <= 0) {
        throw new ValidationError(`Invoice ${sale.invoiceNumber} is already fully paid`);
      }
      if (data.amount > sale.dueAmount + 0.01) {
        throw new ValidationError(
          `Payment amount (${data.amount}) exceeds due amount (${sale.dueAmount})`
        );
      }

      const applied = round2(Math.min(data.amount, sale.dueAmount));
      sale.paidAmount = round2(sale.paidAmount + applied);
      sale.dueAmount = round2(Math.max(0, sale.grandTotal - sale.paidAmount));
      sale.paymentStatus = sale.dueAmount === 0 ? PAYMENT_STATUS.PAID : PAYMENT_STATUS.PARTIAL;
      await sale.save({ session: session || undefined });

      const [payment] = await Payment.create(
        [
          {
            clinicId,
            paymentNumber,
            referenceType: 'SALE',
            saleId: sale._id,
            amount: applied,
            paymentMethod: data.paymentMethod,
            customMethodName: data.customMethodName || '',
            transactionReference: data.transactionReference || '',
            paymentDate: new Date(),
            paymentStatus: PAYMENT_STATUS.COMPLETED,
            idempotencyKey: data.idempotencyKey || undefined,
            notes: data.notes || `Balance payment for ${sale.invoiceNumber}`,
            receivedBy: actor._id,
          },
        ],
        { session: session || undefined }
      );

      await recordAuditLog(
        {
          clinicId,
          user: actor,
          action: 'PAYMENT_SALE_RECORD',
          module: 'PAYMENTS',
          entityType: 'Payment',
          entityId: payment._id,
          description: `Recorded payment ${paymentNumber} (${applied}) for invoice ${sale.invoiceNumber}`,
          req,
        },
        session
      );

      return payment;
    }

    const purchase = await Purchase.findOne({ _id: data.referenceId, clinicId }).session(
      session || null
    );
    if (!purchase) throw new NotFoundError('Purchase not found');
    if (purchase.dueAmount <= 0) {
      throw new ValidationError(`Purchase ${purchase.purchaseNumber} is already fully paid`);
    }
    if (data.amount > purchase.dueAmount + 0.01) {
      throw new ValidationError(
        `Payment amount (${data.amount}) exceeds purchase due amount (${purchase.dueAmount})`
      );
    }

    const applied = round2(Math.min(data.amount, purchase.dueAmount));
    purchase.paidAmount = round2(purchase.paidAmount + applied);
    purchase.dueAmount = round2(Math.max(0, purchase.grandTotal - purchase.paidAmount));
    purchase.paymentStatus =
      purchase.dueAmount === 0 ? PAYMENT_STATUS.PAID : PAYMENT_STATUS.PARTIAL;
    await purchase.save({ session: session || undefined });

    await Supplier.updateOne(
      { _id: purchase.supplierId, clinicId },
      { $inc: { outstandingBalance: -applied } },
      { session: session || undefined }
    );

    const [payment] = await Payment.create(
      [
        {
          clinicId,
          paymentNumber,
          referenceType: 'PURCHASE',
          purchaseId: purchase._id,
          amount: applied,
          paymentMethod: data.paymentMethod,
          customMethodName: data.customMethodName || '',
          transactionReference: data.transactionReference || '',
          paymentDate: new Date(),
          paymentStatus: PAYMENT_STATUS.COMPLETED,
          idempotencyKey: data.idempotencyKey || undefined,
          notes: data.notes || `Supplier payment for ${purchase.purchaseNumber}`,
          receivedBy: actor._id,
        },
      ],
      { session: session || undefined }
    );

    await recordAuditLog(
      {
        clinicId,
        user: actor,
        action: 'PAYMENT_PURCHASE_RECORD',
        module: 'PAYMENTS',
        entityType: 'Payment',
        entityId: payment._id,
        description: `Recorded supplier payment ${paymentNumber} (${applied}) for ${purchase.purchaseNumber}`,
        req,
      },
      session
    );

    return payment;
  });
}
