import mongoose from 'mongoose';
import { ALL_ROLES, ALL_PERMISSIONS } from '../constants/roles.js';

const rolePermissionSchema = new mongoose.Schema(
  {
    clinicId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Clinic',
      required: true,
    },
    role: {
      type: String,
      enum: ALL_ROLES,
      required: true,
    },
    permissions: [
      {
        type: String,
        enum: ALL_PERMISSIONS,
      },
    ],
    description: { type: String, trim: true, default: '' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

rolePermissionSchema.index({ clinicId: 1, role: 1 }, { unique: true });

export const RolePermission = mongoose.model('RolePermission', rolePermissionSchema);
