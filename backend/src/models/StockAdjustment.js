import mongoose from 'mongoose';
import { ADJUSTMENT_TYPES } from '../constants/pharmacy.js';

const stockAdjustmentSchema = new mongoose.Schema(
  {
    clinicId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Clinic',
      required: true,
      index: true,
    },
    adjustmentNumber: {
      type: String,
      required: true,
      trim: true,
    },
    medicineId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Medicine',
      required: true,
      index: true,
    },
    batchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'MedicineBatch',
      required: true,
      index: true,
    },
    adjustmentType: {
      type: String,
      enum: Object.values(ADJUSTMENT_TYPES),
      required: true,
    },
    previousQuantity: {
      type: Number,
      required: true,
      min: 0,
    },
    adjustedQuantity: {
      type: Number,
      required: true,
      min: 0,
    },
    quantityDelta: {
      type: Number,
      required: true,
    },
    reason: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 500,
    },
    notes: {
      type: String,
      trim: true,
      default: '',
    },
    performedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  { timestamps: true }
);

stockAdjustmentSchema.index({ clinicId: 1, adjustmentNumber: 1 }, { unique: true });
stockAdjustmentSchema.index({ clinicId: 1, createdAt: -1 });

export const StockAdjustment = mongoose.model('StockAdjustment', stockAdjustmentSchema);
