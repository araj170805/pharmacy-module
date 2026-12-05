import { z } from 'zod';
import { ALL_PERMISSIONS, ALL_ROLES } from '../../constants/roles.js';

export const createUserSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().email().trim().toLowerCase(),
  phone: z.string().trim().optional().default(''),
  role: z.enum(ALL_ROLES),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .regex(/[A-Z]/, 'Password must contain an uppercase letter')
    .regex(/[0-9]/, 'Password must contain a number'),
  isActive: z.boolean().optional().default(true),
});

export const updateUserSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  phone: z.string().trim().optional(),
  role: z.enum(ALL_ROLES).optional(),
  isActive: z.boolean().optional(),
  newPassword: z
    .string()
    .min(8)
    .regex(/[A-Z]/)
    .regex(/[0-9]/)
    .optional(),
});

export const updateRolePermissionsSchema = z.object({
  permissions: z.array(z.enum(ALL_PERMISSIONS)),
  description: z.string().trim().max(300).optional(),
});
