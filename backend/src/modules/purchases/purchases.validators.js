import { z } from 'zod';
import { PAYMENT_METHODS } from '../../constants/pharmacy.js';

const purchaseItemSchema = z.object({
  medicineId: z.string().min(1, 'Medicine is required'),
  batchNumber: z.string().trim().min(1, 'Batch number is required').max(80),
  manufacturingDate: z.string().optional().nullable(),
  expiryDate: z.string().min(1, 'Expiry date is required'),
  quantity: z.coerce.number().int().min(1, 'Quantity must be at least 1'),
  freeQuantity: z.coerce.number().int().min(0).optional().default(0),
  purchasePrice: z.coerce.number().min(0, 'Purchase price cannot be negative'),
  sellingPrice: z.coerce.number().min(0, 'Selling price cannot be negative'),
  mrp: z.coerce.number().min(0).optional(),
  discountPercent: z.coerce.number().min(0).max(100).optional().default(0),
  taxRate: z.coerce.number().min(0).max(100).optional().default(0),
});

export const createPurchaseSchema = z.object({
  supplierId: z.string().min(1, 'Supplier is required'),
  supplierInvoiceNumber: z.string().trim().min(1, 'Supplier invoice number is required').max(80),
  purchaseDate: z.string().optional(),
  dueDate: z.string().optional().nullable(),
  items: z.array(purchaseItemSchema).min(1, 'At least one purchase item is required'),
  discount: z.coerce.number().min(0).optional().default(0),
  paidAmount: z.coerce.number().min(0).optional().default(0),
  paymentMethod: z.enum(Object.values(PAYMENT_METHODS)).optional().default(PAYMENT_METHODS.BANK_TRANSFER),
  transactionReference: z.string().trim().optional().default(''),
  notes: z.string().trim().max(500).optional().default(''),
  confirmImmediately: z.boolean().optional().default(false),
});

export const cancelPurchaseSchema = z.object({
  reason: z.string().trim().min(3, 'Cancellation reason is required').max(300),
});
