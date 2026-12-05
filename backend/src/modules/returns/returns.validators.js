import { z } from 'zod';
import { PAYMENT_METHODS } from '../../constants/pharmacy.js';

export const createSalesReturnSchema = z.object({
  saleId: z.string().min(1, 'Original sale is required'),
  returnReason: z.string().trim().min(3, 'Return reason is required').max(500),
  refundMethod: z.enum(Object.values(PAYMENT_METHODS)).default(PAYMENT_METHODS.CASH),
  items: z
    .array(
      z.object({
        saleItemId: z.string().min(1, 'Sale item ID is required'),
        returnQuantity: z.coerce.number().int().min(1, 'Return quantity must be at least 1'),
        packageIntact: z.boolean(),
        batchVerified: z.boolean(),
        expiryVerified: z.boolean(),
      })
    )
    .min(1, 'At least one return item is required'),
});
