import { Router } from 'express'
import { requireAuth, requirePermission } from './middleware.js'
import { create, list, me, update } from './controller.js'

export const authRoutes = Router()
authRoutes.get('/auth/me', requireAuth, me)
authRoutes.get('/users', requireAuth, requirePermission('users.read'), list)
authRoutes.post('/users', requireAuth, requirePermission('users.create'), create)
authRoutes.patch('/users/:id', requireAuth, requirePermission('users.manage'), update)
