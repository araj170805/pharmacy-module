import mongoose from 'mongoose';

function normalizeToken(val) {
  return String(val || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function buildMedicineSignature({
  medicineName,
  dosageForm,
  strength,
  packSize,
  unit,
  brandName,
}) {
  return [
    normalizeToken(medicineName),
    normalizeToken(dosageForm),
    normalizeToken(strength),
    normalizeToken(packSize),
    normalizeToken(unit),
    normalizeToken(brandName),
  ].join('|');
}

const medicineSchema = new mongoose.Schema(
  {
    clinicId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Clinic',
      required: true,
      index: true,
    },
    medicineName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    genericName: {
      type: String,
      trim: true,
      default: '',
      maxlength: 200,
    },
    brandName: {
      type: String,
      trim: true,
      default: '',
      maxlength: 150,
    },
    category: {
      type: String,
      trim: true,
      default: 'General',
      maxlength: 100,
      index: true,
    },
    dosageForm: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    strength: {
      type: String,
      trim: true,
      default: '',
      maxlength: 80,
    },
    manufacturer: {
      type: String,
      required: true,
      trim: true,
      maxlength: 150,
    },
    packSize: {
      type: String,
      trim: true,
      default: '10',
      maxlength: 50,
    },
    unit: {
      type: String,
      required: true,
      trim: true,
      default: 'Tablet',
      maxlength: 40,
    },
    barcode: {
      type: String,
      trim: true,
      default: undefined,
      maxlength: 80,
    },
    hsnCode: {
      type: String,
      trim: true,
      default: '',
      maxlength: 30,
    },
    gstRate: {
      type: Number,
      min: 0,
      max: 100,
      default: 12,
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: 1000,
    },
    reorderLevel: {
      type: Number,
      min: 0,
      default: 20,
    },
    minimumStock: {
      type: Number,
      min: 0,
      default: 10,
    },
    maximumStock: {
      type: Number,
      min: 0,
      default: 1000,
    },
    prescriptionRequired: {
      type: Boolean,
      default: false,
      index: true,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    normalizedSignature: {
      type: String,
      required: true,
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

medicineSchema.pre('validate', function preValidate(next) {
  this.normalizedSignature = buildMedicineSignature(this);
  if (this.barcode === '') {
    this.barcode = undefined;
  }
  next();
});

medicineSchema.index({ clinicId: 1, normalizedSignature: 1 }, { unique: true });
medicineSchema.index(
  { clinicId: 1, barcode: 1 },
  { unique: true, partialFilterExpression: { barcode: { $type: 'string', $gt: '' } } }
);
medicineSchema.index({
  medicineName: 'text',
  genericName: 'text',
  brandName: 'text',
  manufacturer: 'text',
  category: 'text',
});
medicineSchema.index({ clinicId: 1, medicineName: 1 });
medicineSchema.index({ clinicId: 1, isActive: 1, category: 1 });

export const Medicine = mongoose.model('Medicine', medicineSchema);
