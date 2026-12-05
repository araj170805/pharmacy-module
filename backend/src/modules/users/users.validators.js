import { z } from 'zod';
import { ALL_PERMISSIONS, ALL_ROLES } from '../../constants/roles.js';

const strongPasswordSchema = z
  .string({ required_error: 'Password is required' })
  .min(8, 'Password must be at least 8 characters')
  .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
  .regex(/[0-9]/, 'Password must contain at least one number');

export const createUserSchema = z.object({
  name: z
    .string({ required_error: 'Full name is required' })
    .trim()
    .min(2, 'Full name must be at least 2 characters')
    .max(100, 'Full name cannot exceed 100 characters'),
  email: z
    .string({ required_error: 'Email is required' })
    .trim()
    .toLowerCase()
    .email('Please enter a valid email address'),
  phone: z.string().trim().max(30, 'Phone cannot exceed 30 characters').optional().default(''),
  role: z.enum(ALL_ROLES, {
    errorMap: () => ({ message: 'Please select a valid role' }),
  }),
  password: strongPasswordSchema,
  isActive: z.boolean().optional().default(true),
});

export const updateUserSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Full name must be at least 2 characters')
    .max(100, 'Full name cannot exceed 100 characters')
    .optional(),
  phone: z.string().trim().max(30, 'Phone cannot exceed 30 characters').optional(),
  role: z
    .enum(ALL_ROLES, {
      errorMap: () => ({ message: 'Please select a valid role' }),
    })
    .optional(),
  isActive: z.boolean().optional(),
  newPassword: z.preprocess(
    (val) => (val === '' ? undefined : val),
    strongPasswordSchema.optional()
  ),
});

export const updateRolePermissionsSchema = z.object({
  permissions: z.array(z.enum(ALL_PERMISSIONS)),
  description: z.string().trim().max(300).optional(),
});
