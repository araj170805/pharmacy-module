import { z } from 'zod';

export const loginSchema = z
  .object({
    email: z.string().trim().toLowerCase().min(1).optional(),
    username: z.string().trim().toLowerCase().min(1).optional(),
    identifier: z.string().trim().toLowerCase().min(1).optional(),
    password: z.string().min(1, 'Password is required'),
    clinicCode: z.string().trim().toLowerCase().optional(),
  })
  .refine((data) => Boolean(data.email || data.username || data.identifier), {
    message: 'Username or email is required',
    path: ['email'],
  });

export const setupAdminSchema = z.object({
  clinicCode: z.string().trim().toLowerCase().min(2).max(50).optional(),
  clinicName: z.string().trim().min(2).max(150),
  pharmacyName: z.string().trim().min(2).max(150).optional(),
  name: z.string().trim().min(2).max(100),
  email: z.string().email().trim().toLowerCase(),
  phone: z.string().trim().optional().default(''),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .regex(/[A-Z]/, 'Password must contain an uppercase letter')
    .regex(/[0-9]/, 'Password must contain a number'),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z
    .string()
    .min(8, 'New password must be at least 8 characters')
    .regex(/[A-Z]/, 'New password must contain an uppercase letter')
    .regex(/[0-9]/, 'New password must contain a number'),
});

export const forgotPasswordSchema = z.object({
  email: z.string().email().trim().toLowerCase(),
  clinicCode: z.string().trim().toLowerCase().optional(),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(10),
  newPassword: z
    .string()
    .min(8, 'New password must be at least 8 characters')
    .regex(/[A-Z]/, 'New password must contain an uppercase letter')
    .regex(/[0-9]/, 'New password must contain a number'),
});
