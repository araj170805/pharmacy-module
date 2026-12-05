import mongoose from 'mongoose';
import { PAYMENT_METHODS, PAYMENT_STATUS, SALE_STATUS } from '../constants/pharmacy.js';

const saleSchema = new mongoose.Schema(
  {
    clinicId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Clinic',
      required: true,
      index: true,
    },
    invoiceNumber: {
      type: String,
      required: true,
      trim: true,
    },
    idempotencyKey: {
      type: String,
      trim: true,
      default: undefined,
    },
    customerName: {
      type: String,
      required: true,
      trim: true,
      default: 'Walk-in Customer',
      maxlength: 150,
    },
    customerPhone: {
      type: String,
      trim: true,
      default: '',
      maxlength: 30,
    },
    // Optional reference for future Patient / Doctor Prescription (RX) integration
    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
      index: true,
    },
    prescriptionId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
      index: true,
    },
    items: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'SaleItem',
      },
    ],
    subtotal: { type: Number, required: true, min: 0 },
    discount: { type: Number, default: 0, min: 0 },
    discountPercent: { type: Number, default: 0, min: 0, max: 100 },
    taxAmount: { type: Number, default: 0, min: 0 },
    grandTotal: { type: Number, required: true, min: 0 },
    paidAmount: { type: Number, default: 0, min: 0 },
    dueAmount: { type: Number, default: 0, min: 0 },
    paymentMethod: {
      type: String,
      enum: Object.values(PAYMENT_METHODS),
      default: PAYMENT_METHODS.CASH,
    },
    paymentStatus: {
      type: String,
      enum: [PAYMENT_STATUS.UNPAID, PAYMENT_STATUS.PARTIAL, PAYMENT_STATUS.PAID],
      default: PAYMENT_STATUS.PAID,
      index: true,
    },
    saleStatus: {
      type: String,
      enum: Object.values(SALE_STATUS),
      default: SALE_STATUS.COMPLETED,
      index: true,
    },
    notes: { type: String, trim: true, default: '' },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  { timestamps: true }
);

saleSchema.index({ clinicId: 1, invoiceNumber: 1 }, { unique: true });
saleSchema.index(
  { clinicId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string', $gt: '' } } }
);
saleSchema.index({ clinicId: 1, createdAt: -1 });
saleSchema.index({ clinicId: 1, customerPhone: 1 });

export const Sale = mongoose.model('Sale', saleSchema);
