import mongoose from 'mongoose';

const counterSchema = new mongoose.Schema(
  {
    clinicId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Clinic',
      required: true,
    },
    key: {
      type: String,
      required: true,
      trim: true,
    },
    seq: {
      type: Number,
      default: 0,
    },
  },
  { timestamps: true }
);

counterSchema.index({ clinicId: 1, key: 1 }, { unique: true });

export const Counter = mongoose.model('Counter', counterSchema);
