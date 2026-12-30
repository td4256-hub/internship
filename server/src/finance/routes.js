
import { Router } from 'express'
import { requireAuth, requirePermission } from '../auth/middleware.js'
import { financeController, financeActions } from './controller.js'

export const financeRoutes = Router()

function route(method, path, permissions, action) {
  financeRoutes[method](
    path,
    requireAuth,
    ...permissions.split(' ').map(requirePermission),
    financeController(action),
  )
}

route('get', '/finance/dashboard', 'finance.read', () => financeActions.dashboard())

route('get', '/finance/payments', 'finance.read', () => financeActions.payments())

route('get', '/finance/invoices/outstanding', 'finance.read', () => financeActions.outstanding())

route('get', '/finance/reports', 'finance.read', () => financeActions.reports())

route('get', '/finance/notifications', 'finance.read', () => financeActions.notifications())

route('post', '/finance/payments', 'finance.read finance.write', (req) => financeActions.recordPayment(req))
