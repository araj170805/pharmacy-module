import { z } from 'zod';
import { PAYMENT_METHODS } from '../../constants/pharmacy.js';

const cartItemSchema = z.object({
  medicineId: z.string().min(1, 'Medicine is required'),
  quantity: z.coerce.number().int().min(1, 'Quantity must be at least 1'),
  overrideBatchId: z.string().optional().nullable(),
  overrideReason: z.string().trim().max(300).optional().default(''),
});

export const previewFefoSchema = z.object({
  items: z.array(cartItemSchema).min(1, 'At least one item is required'),
  discountPercent: z.coerce.number().min(0).max(100).optional().default(0),
});

export const createSaleSchema = z.object({
  idempotencyKey: z.string().trim().min(6).max(120).optional(),
  customerName: z.string().trim().min(1).max(150).optional().default('Walk-in Customer'),
  customerPhone: z.string().trim().max(30).optional().default(''),
  customerId: z.string().optional().nullable(),
  prescriptionId: z.string().optional().nullable(),
  items: z.array(cartItemSchema).min(1, 'At least one item is required'),
  discountPercent: z.coerce.number().min(0).max(100).optional().default(0),
  paidAmount: z.coerce.number().min(0).optional(),
  paymentMethod: z.enum(Object.values(PAYMENT_METHODS)).default(PAYMENT_METHODS.CASH),
  customMethodName: z.string().trim().max(50).optional().default(''),
  transactionReference: z.string().trim().max(120).optional().default(''),
  notes: z.string().trim().max(500).optional().default(''),
});
