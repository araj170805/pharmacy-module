import { z } from 'zod';
import { BATCH_STATUS } from '../../constants/pharmacy.js';

export const createBatchSchema = z.object({
  medicineId: z.string().min(1, 'Medicine is required'),
  batchNumber: z.string().trim().min(1, 'Batch number is required').max(80),
  manufacturingDate: z.string().optional().nullable(),
  expiryDate: z.string().min(1, 'Expiry date is required'),
  quantityReceived: z.coerce.number().int().min(0, 'Quantity cannot be negative'),
  purchasePrice: z.coerce.number().min(0, 'Purchase price cannot be negative'),
  sellingPrice: z.coerce.number().min(0, 'Selling price cannot be negative'),
  mrp: z.coerce.number().min(0).optional(),
  gstRate: z.coerce.number().min(0).max(100).optional(),
  supplierId: z.string().optional().nullable(),
  notes: z.string().trim().max(500).optional().default(''),
});

export const updateBatchSchema = z.object({
  sellingPrice: z.coerce.number().min(0).optional(),
  purchasePrice: z.coerce.number().min(0).optional(),
  mrp: z.coerce.number().min(0).optional(),
  batchStatus: z.enum([BATCH_STATUS.ACTIVE, BATCH_STATUS.DAMAGED, BATCH_STATUS.BLOCKED, BATCH_STATUS.EXPIRED]).optional(),
  notes: z.string().trim().max(500).optional(),
});
