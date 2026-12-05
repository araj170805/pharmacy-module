import { z } from 'zod';
import { PAYMENT_METHODS } from '../../constants/pharmacy.js';

export const recordPaymentSchema = z.object({
  referenceType: z.enum(['SALE', 'PURCHASE']),
  referenceId: z.string().min(1),
  amount: z.coerce.number().positive('Payment amount must be greater than zero'),
  paymentMethod: z.enum(Object.values(PAYMENT_METHODS)),
  customMethodName: z.string().trim().max(50).optional().default(''),
  transactionReference: z.string().trim().max(120).optional().default(''),
  idempotencyKey: z.string().trim().min(6).max(120).optional(),
  notes: z.string().trim().max(500).optional().default(''),
});
