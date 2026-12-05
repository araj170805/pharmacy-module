import mongoose from 'mongoose';

const saleItemSchema = new mongoose.Schema(
  {
    clinicId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Clinic',
      required: true,
      index: true,
    },
    saleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Sale',
      required: true,
      index: true,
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
    medicineName: { type: String, required: true, trim: true },
    batchNumber: { type: String, required: true, trim: true, uppercase: true },
    expiryDateSnapshot: { type: Date, required: true },
    quantity: { type: Number, required: true, min: 1 },
    returnedQuantity: { type: Number, default: 0, min: 0 },
    unitPrice: { type: Number, required: true, min: 0 },
    purchasePriceSnapshot: { type: Number, required: true, min: 0 },
    discount: { type: Number, default: 0, min: 0 },
    taxRate: { type: Number, default: 0, min: 0, max: 100 },
    taxAmount: { type: Number, default: 0, min: 0 },
    lineTotal: { type: Number, required: true, min: 0 },
    wasFefoSuggested: { type: Boolean, default: true },
    batchOverrideReason: { type: String, trim: true, default: '' },
  },
  { timestamps: true }
);

saleItemSchema.index({ clinicId: 1, saleId: 1 });

export const SaleItem = mongoose.model('SaleItem', saleItemSchema);
