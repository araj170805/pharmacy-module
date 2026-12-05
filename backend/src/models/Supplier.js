import mongoose from 'mongoose';

const supplierSchema = new mongoose.Schema(
  {
    clinicId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Clinic',
      required: true,
      index: true,
    },
    supplierName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    contactPerson: {
      type: String,
      trim: true,
      default: '',
      maxlength: 120,
    },
    phone: {
      type: String,
      required: true,
      trim: true,
      maxlength: 30,
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
      maxlength: 150,
    },
    address: {
      type: String,
      trim: true,
      default: '',
      maxlength: 500,
    },
    gstin: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
      maxlength: 30,
    },
    drugLicenseNumber: {
      type: String,
      trim: true,
      default: '',
      maxlength: 80,
    },
    paymentTerms: {
      type: String,
      trim: true,
      default: 'Net 30',
      maxlength: 100,
    },
    outstandingBalance: {
      type: Number,
      default: 0,
      min: 0,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

supplierSchema.index({ clinicId: 1, supplierName: 1 }, { unique: true });

export const Supplier = mongoose.model('Supplier', supplierSchema);
