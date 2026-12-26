import type { RequestHandler } from 'express'
import { authDependencies } from './dependencies.js'
import type { AuthenticatedUser } from './types.js'

declare module 'express-serve-static-core' { interface Request { authUser?: AuthenticatedUser } }

export const requireAuth: RequestHandler = async (req, res, next) => {
  const match = /^Bearer (\S+)$/i.exec(req.header('authorization') ?? '')
  if (!match) { res.status(401).json({ error: { code: 'unauthenticated', message: 'Bearer token required' } }); return }
  try {
    const identity = await authDependencies.verify(match[1])
    if (!identity) { res.status(401).json({ error: { code: 'invalid_token', message: 'Invalid or expired token' } }); return }
    const user = await authDependencies.findUser(identity.id, identity.email)
    if (!user) { res.status(403).json({ error: { code: 'account_unavailable', message: 'Account is not active or provisioned' } }); return }
    req.authUser = user
    next()
  } catch (error) { next(error) }
}

export const requirePermission = (permission: string): RequestHandler => (req, res, next) => {
  if (!req.authUser?.permissions.includes(permission)) { res.status(403).json({ error: { code: 'forbidden', message: 'Permission denied' } }); return }
  next()
}

export const requireOwner: RequestHandler = (req, res, next) => {
  if (req.authUser?.role !== 'business_owner') { res.status(403).json({ error: { code: 'forbidden', message: 'Owner access required' } }); return }
  next()
}
