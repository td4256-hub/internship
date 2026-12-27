import { z } from 'zod'
const optional = (s) =>
  z
    .union([s, z.literal(''), z.null()])
    .transform((v) => v || null)
    .optional()
export const customer = z.strictObject({
  customer_name: z
    .string()
    .trim()
    .min(1)
    .max(150)
    .transform((v) => v.replace(/\s+/g, ' ')),
  email: optional(z.string().trim().max(150).pipe(z.email())),
  phone: optional(
    z
      .string()
      .trim()
      .max(30)
      .regex(/^\+?[\d ()-]+$/)
      .refine(
        (v) => /^\d{7,15}$/.test(v.replace(/\D/g, '')),
        'Enter 7 to 15 digits',
      ),
  ),
  billing_address: optional(z.string().trim().max(2000)),
  is_active: z.boolean().optional(),
})
