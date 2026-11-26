import { z } from 'zod';
import { Request, Response, NextFunction } from 'express';

export const ISLANDS = [
  'Agatti',
  'Amini',
  'Andrott',
  'Bangaram',
  'Bitra',
  'Chetlat',
  'Kadmat',
  'Kalpeni',
  'Kavaratti',
  'Kiltan',
  'Minicoy'
] as const;

export const submissionSchema = z.object({
  campaignSlug: z.string().optional(),
  campaignId: z.union([z.string(), z.number()]).optional(),
  fullName: z.string().min(2, 'Full name is required (at least 2 characters)'),
  relationship: z.string().optional(),
  parentSpouseName: z.string().optional(),
  houseName: z.string().optional(),
  island: z.string().optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  pinCode: z
    .string()
    .optional()
    .refine(val => !val || !val.trim() || /^\d{6}$/.test(val.trim()), {
      message: 'PIN Code must be a 6-digit number (e.g. 682555)'
    }),
  email: z
    .string()
    .optional()
    .refine(val => !val || !val.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val.trim()), {
      message: 'Please enter a valid email address'
    }),
  phone: z.string().trim().regex(/^[6-9]\d{9}$/, 'Please enter a valid 10-digit Indian mobile number'),
  place: z.string().min(1, 'Place of signing is required'),
  date: z.string().regex(/^\d{2}\.\d{2}\.\d{4}$/, 'Date must be formatted as DD.MM.YYYY'),
  signatureType: z.enum(['drawn', 'uploaded']),
  signatureData: z.string().optional(),
  customRemarks: z.string().optional(),
  customFields: z.union([z.string(), z.record(z.any())]).optional(),
  selectedLetterNumbers: z.union([z.string(), z.array(z.union([z.number(), z.string()]))]).optional(),
  idempotencyKey: z.string().optional()
});

export function validateSubmission(req: Request, res: Response, next: NextFunction) {
  try {
    const parsed = submissionSchema.parse(req.body);
    req.body = parsed;
    next();
  } catch (err: any) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: err.errors.map(e => ({ field: e.path.join('.'), message: e.message }))
      });
    }
    next(err);
  }
}

export const adminLoginSchema = z.object({
  username: z.string().min(1, 'Username or email is required'),
  password: z.string().min(1, 'Password is required')
});

export function validateAdminLogin(req: Request, res: Response, next: NextFunction) {
  try {
    const parsed = adminLoginSchema.parse(req.body);
    req.body = parsed;
    next();
  } catch (err: any) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({
        success: false,
        message: 'Invalid login details',
        errors: err.errors.map(e => ({ field: e.path.join('.'), message: e.message }))
      });
    }
    next(err);
  }
}
