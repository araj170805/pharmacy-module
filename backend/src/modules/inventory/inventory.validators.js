import { z } from 'zod';
import { ADJUSTMENT_TYPES } from '../../constants/pharmacy.js';

export const stockAdjustmentSchema = z.object({
  batchId: z.string().min(1, 'Batch is required'),
  adjustmentType: z.enum(Object.values(ADJUSTMENT_TYPES)),
  newQuantity: z.coerce.number().int().min(0, 'Stock quantity cannot be negative'),
  reason: z.string().trim().min(3, 'Reason must be at least 3 characters').max(500),
  notes: z.string().trim().max(500).optional().default(''),
});

export const physicalVerificationSchema = z.object({
  reason: z.string().trim().min(3).max(500).default('Physical stock verification'),
  items: z
    .array(
      z.object({
        batchId: z.string().min(1),
        countedQuantity: z.coerce.number().int().min(0),
        notes: z.string().trim().max(300).optional().default(''),
      })
    )
    .min(1, 'At least one batch verification item is required'),
});
