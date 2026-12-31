import { z } from 'zod'
import { roleNames } from './types.js'

export const createUserSchema = z.object({ email: z.email(), fullName: z.string().trim().min(1).max(100), role: z.enum(roleNames) }).strict()
export const updateUserSchema = z.object({ role: z.enum(roleNames).optional(), isActive: z.boolean().optional(), fullName: z.string().trim().min(1).max(100).optional() }).strict().refine(value => Object.keys(value).length > 0)
export const idSchema = z.uuid()
