import { z } from 'zod';

export const createSupplierSchema = z.object({
  supplierName: z.string().trim().min(2, 'Supplier name is required').max(200),
  contactPerson: z.string().trim().max(120).optional().default(''),
  phone: z.string().trim().min(5, 'Valid phone number is required').max(30),
  email: z.string().trim().email().or(z.literal('')).optional().default(''),
  address: z.string().trim().max(500).optional().default(''),
  gstin: z.string().trim().max(30).optional().default(''),
  drugLicenseNumber: z.string().trim().max(80).optional().default(''),
  paymentTerms: z.string().trim().max(100).optional().default('Net 30'),
  isActive: z.boolean().optional().default(true),
});

export const updateSupplierSchema = createSupplierSchema.partial();
