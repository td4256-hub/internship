import type { RequestHandler } from 'express'
import { userService } from './service.js'
import { createUserSchema, idSchema, updateUserSchema } from './validators.js'

export const me: RequestHandler = (req, res) => { res.json({ data: req.authUser }) }
export const list: RequestHandler = async (_req, res, next) => { try { res.json({ data: await userService.list() }) } catch (error) { next(error) } }
export const create: RequestHandler = async (req, res, next) => {
  const parsed = createUserSchema.safeParse(req.body)
  if (!parsed.success) { res.status(400).json({ error: { code: 'validation_error', message: 'Invalid user input' } }); return }
  if (req.authUser?.role !== 'business_owner' && ['business_owner', 'system_administrator'].includes(parsed.data.role)) { res.status(403).json({ error: { code: 'forbidden', message: 'Permission denied' } }); return }
  try { res.status(201).json({ data: await userService.create(parsed.data.email, parsed.data.fullName, parsed.data.role) }) } catch (error) { next(error) }
}
export const update: RequestHandler = async (req, res, next) => {
  const id = idSchema.safeParse(req.params.id)
  const changes = updateUserSchema.safeParse(req.body)
  if (!id.success || !changes.success) { res.status(400).json({ error: { code: 'validation_error', message: 'Invalid user input' } }); return }
  try {
    const result = await userService.update(req.authUser!, id.data, changes.data)
    if (result.forbidden) { res.status(403).json({ error: { code: 'forbidden', message: 'Permission denied' } }); return }
    if (!result.updated) { res.status(404).json({ error: { code: 'not_found', message: 'User not found' } }); return }
    res.json({ data: { id: id.data } })
  } catch (error) { next(error) }
}
