import { z } from 'zod';

const barcodeSchema = z
  .string()
  .trim()
  .max(80)
  .refine(
    (val) => val === '' || /^[A-Za-z0-9\-_.]{4,80}$/.test(val),
    'Barcode must be 4-80 alphanumeric characters (or -, _, .)'
  )
  .optional()
  .default('');

export const createMedicineSchema = z.object({
  medicineName: z.string().trim().min(2, 'Medicine name is required').max(200),
  genericName: z.string().trim().max(200).optional().default(''),
  brandName: z.string().trim().max(150).optional().default(''),
  category: z.string().trim().min(1).max(100).optional().default('General'),
  dosageForm: z.string().trim().min(2, 'Dosage form is required').max(80),
  strength: z.string().trim().max(80).optional().default(''),
  manufacturer: z.string().trim().min(2, 'Manufacturer is required').max(150),
  packSize: z.string().trim().max(50).optional().default('10'),
  unit: z.string().trim().min(1, 'Unit is required').max(40).default('Tablet'),
  barcode: barcodeSchema,
  hsnCode: z.string().trim().max(30).optional().default(''),
  gstRate: z.coerce.number().min(0).max(100).optional().default(12),
  description: z.string().trim().max(1000).optional().default(''),
  reorderLevel: z.coerce.number().min(0).optional().default(20),
  minimumStock: z.coerce.number().min(0).optional().default(10),
  maximumStock: z.coerce.number().min(0).optional().default(1000),
  prescriptionRequired: z.boolean().optional().default(false),
});

export const updateMedicineSchema = createMedicineSchema.partial().extend({
  isActive: z.boolean().optional(),
});
