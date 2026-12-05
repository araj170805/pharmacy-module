import mongoose from 'mongoose';
import { BATCH_STATUS } from '../constants/pharmacy.js';

const medicineBatchSchema = new mongoose.Schema(
  {
    clinicId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Clinic',
      required: true,
      index: true,
    },
    medicineId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Medicine',
      required: true,
      index: true,
    },
    batchNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 80,
    },
    manufacturingDate: {
      type: Date,
    },
    expiryDate: {
      type: Date,
      required: true,
      index: true,
    },
    quantityReceived: {
      type: Number,
      required: true,
      min: 0,
    },
    availableQuantity: {
      type: Number,
      required: true,
      min: 0,
    },
    reservedQuantity: {
      type: Number,
      default: 0,
      min: 0,
    },
    purchasePrice: {
      type: Number,
      required: true,
      min: 0,
    },
    sellingPrice: {
      type: Number,
      required: true,
      min: 0,
    },
    mrp: {
      type: Number,
      min: 0,
    },
    gstRate: {
      type: Number,
      min: 0,
      max: 100,
      default: 12,
    },
    supplierId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Supplier',
      default: null,
    },
    purchaseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Purchase',
      default: null,
    },
    batchStatus: {
      type: String,
      enum: Object.values(BATCH_STATUS),
      default: BATCH_STATUS.ACTIVE,
      index: true,
    },
    notes: {
      type: String,
      trim: true,
      default: '',
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

medicineBatchSchema.pre('validate', function validateBatchDates(next) {
  if (this.manufacturingDate && this.expiryDate && this.manufacturingDate >= this.expiryDate) {
    return next(new Error('Manufacturing date must be strictly before expiry date'));
  }
  if (this.mrp == null) {
    this.mrp = this.sellingPrice;
  }
  return next();
});

medicineBatchSchema.index({ clinicId: 1, medicineId: 1, batchNumber: 1 }, { unique: true });
medicineBatchSchema.index({ clinicId: 1, medicineId: 1, batchStatus: 1, expiryDate: 1 });
medicineBatchSchema.index({ clinicId: 1, expiryDate: 1, batchStatus: 1 });
medicineBatchSchema.index({ clinicId: 1, batchNumber: 1 });

export const MedicineBatch = mongoose.model('MedicineBatch', medicineBatchSchema);
