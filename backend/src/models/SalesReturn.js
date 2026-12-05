import mongoose from 'mongoose';
import { PAYMENT_METHODS } from '../constants/pharmacy.js';

const salesReturnItemSchema = new mongoose.Schema(
  {
    saleItemId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SaleItem',
      required: true,
    },
    medicineId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Medicine',
      required: true,
    },
    batchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'MedicineBatch',
      required: true,
    },
    medicineName: { type: String, required: true },
    batchNumber: { type: String, required: true },
    returnQuantity: { type: Number, required: true, min: 1 },
    unitPrice: { type: Number, required: true, min: 0 },
    taxAmount: { type: Number, default: 0, min: 0 },
    refundAmount: { type: Number, required: true, min: 0 },
    packageIntact: { type: Boolean, required: true },
    batchVerified: { type: Boolean, required: true },
    expiryVerified: { type: Boolean, required: true },
    restockEligible: { type: Boolean, required: true },
    restockedQuantity: { type: Number, default: 0, min: 0 },
    restockDeniedReason: { type: String, trim: true, default: '' },
  },
  { _id: true }
);

const salesReturnSchema = new mongoose.Schema(
  {
    clinicId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Clinic',
      required: true,
      index: true,
    },
    returnNumber: {
      type: String,
      required: true,
      trim: true,
    },
    saleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Sale',
      required: true,
      index: true,
    },
    invoiceNumber: {
      type: String,
      required: true,
      trim: true,
    },
    items: {
      type: [salesReturnItemSchema],
      validate: [(v) => Array.isArray(v) && v.length > 0, 'Return must have at least one item'],
    },
    totalRefundAmount: { type: Number, required: true, min: 0 },
    refundMethod: {
      type: String,
      enum: Object.values(PAYMENT_METHODS),
      default: PAYMENT_METHODS.CASH,
    },
    returnReason: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
    },
    returnDate: {
      type: Date,
      default: Date.now,
    },
    processedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  { timestamps: true }
);

salesReturnSchema.index({ clinicId: 1, returnNumber: 1 }, { unique: true });
salesReturnSchema.index({ clinicId: 1, returnDate: -1 });

export const SalesReturn = mongoose.model('SalesReturn', salesReturnSchema);
