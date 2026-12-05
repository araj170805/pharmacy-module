import { z } from 'zod';

export const updateSettingsSchema = z.object({
  pharmacyName: z.string().trim().min(2).max(150).optional(),
  address: z.string().trim().max(500).optional(),
  phone: z.string().trim().max(40).optional(),
  email: z.string().trim().email().or(z.literal('')).optional(),
  gstin: z.string().trim().max(30).optional(),
  drugLicenseNumber: z.string().trim().max(80).optional(),
  currencyCode: z.string().trim().min(2).max(10).optional(),
  currencySymbol: z.string().trim().min(1).max(5).optional(),
  defaultGstRate: z.coerce.number().min(0).max(100).optional(),
  taxEnabled: z.boolean().optional(),
  taxInclusivePricing: z.boolean().optional(),
  invoicePrefix: z.string().trim().min(1).max(10).optional(),
  purchasePrefix: z.string().trim().min(1).max(10).optional(),
  returnPrefix: z.string().trim().min(1).max(10).optional(),
  invoiceFooter: z.string().trim().max(500).optional(),
  expiryWarningThresholds: z
    .array(z.coerce.number().int().min(1).max(730))
    .min(1)
    .optional(),
  returnWindowDays: z.coerce.number().int().min(0).max(365).optional(),
  allowBatchOverrideWithReason: z.boolean().optional(),
  maxDiscountPercent: z.coerce.number().min(0).max(100).optional(),
  customPaymentMethods: z.array(z.string().trim().min(1).max(50)).optional(),
});
