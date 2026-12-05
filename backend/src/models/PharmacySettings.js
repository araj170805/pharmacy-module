import mongoose from 'mongoose';
import { DEFAULT_EXPIRY_THRESHOLDS } from '../constants/pharmacy.js';

const pharmacySettingsSchema = new mongoose.Schema(
  {
    clinicId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Clinic',
      required: true,
      unique: true,
      index: true,
    },
    pharmacyName: { type: String, trim: true, default: 'MedCore Pharmacy' },
    address: { type: String, trim: true, default: '' },
    phone: { type: String, trim: true, default: '' },
    email: { type: String, trim: true, default: '' },
    gstin: { type: String, trim: true, uppercase: true, default: '' },
    drugLicenseNumber: { type: String, trim: true, default: '' },
    currencyCode: { type: String, trim: true, uppercase: true, default: 'INR' },
    currencySymbol: { type: String, trim: true, default: '₹' },
    defaultGstRate: { type: Number, min: 0, max: 100, default: 12 },
    taxEnabled: { type: Boolean, default: true },
    taxInclusivePricing: { type: Boolean, default: false },
    invoicePrefix: { type: String, trim: true, uppercase: true, default: 'INV' },
    purchasePrefix: { type: String, trim: true, uppercase: true, default: 'PO' },
    returnPrefix: { type: String, trim: true, uppercase: true, default: 'RET' },
    invoiceFooter: {
      type: String,
      trim: true,
      default: 'Thank you for choosing our pharmacy. Medicines once opened cannot be returned.',
    },
    expiryWarningThresholds: {
      type: [Number],
      default: () => [...DEFAULT_EXPIRY_THRESHOLDS],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0 && arr.every((n) => n > 0 && n <= 730),
        message: 'Expiry warning thresholds must be positive numbers up to 730 days',
      },
    },
    returnWindowDays: { type: Number, min: 0, max: 365, default: 15 },
    allowBatchOverrideWithReason: { type: Boolean, default: true },
    maxDiscountPercent: { type: Number, min: 0, max: 100, default: 25 },
    customPaymentMethods: { type: [String], default: [] },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

export const PharmacySettings = mongoose.model('PharmacySettings', pharmacySettingsSchema);
