import { beforeEach, describe, expect, it, vi } from 'vitest'
import request from 'supertest'
import { app } from '../src/app.js'
import { authDependencies } from '../src/auth/dependencies.js'
import express from 'express'
import { requireOwner } from '../src/auth/middleware.js'

const id = '11111111-1111-4111-8111-111111111111'
const owner = { id, email: 'owner@example.test', fullName: 'Owner', role: 'business_owner' as const, permissions: ['users.read', 'users.create', 'users.manage'] }
beforeEach(() => { vi.restoreAllMocks() })

describe('authentication and authorization', () => {
  it('rejects missing and invalid or expired tokens', async () => {
    expect((await request(app).get('/api/v1/auth/me')).status).toBe(401)
    vi.spyOn(authDependencies, 'verify').mockResolvedValue(null)
    for (const token of ['invalid', 'expired']) expect((await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${token}`)).status).toBe(401)
  })
  it('denies unprovisioned and inactive identities', async () => {
    vi.spyOn(authDependencies, 'verify').mockResolvedValue({ id, email: owner.email })
    vi.spyOn(authDependencies, 'findUser').mockResolvedValue(null)
    expect((await request(app).get('/api/v1/auth/me').set('Authorization', 'Bearer valid')).status).toBe(403)
  })
  it('returns the server-resolved identity and denies missing permission', async () => {
    vi.spyOn(authDependencies, 'verify').mockResolvedValue({ id, email: owner.email })
    vi.spyOn(authDependencies, 'findUser').mockResolvedValue({ ...owner, permissions: [] })
    const me = await request(app).get('/api/v1/auth/me').set('Authorization', 'Bearer valid').set('x-user-role', 'business_owner')
    expect(me.body.data.id).toBe(id)
    expect((await request(app).get('/api/v1/users').set('Authorization', 'Bearer valid')).status).toBe(403)
  })
  it('prevents self role changes and administrator escalation', async () => {
    vi.spyOn(authDependencies, 'verify').mockResolvedValue({ id, email: owner.email })
    vi.spyOn(authDependencies, 'findUser').mockResolvedValue(owner)
    const update = vi.spyOn(authDependencies, 'updateUser').mockResolvedValue(true)
    expect((await request(app).patch(`/api/v1/users/${id}`).set('Authorization', 'Bearer valid').send({ role: 'system_administrator' })).status).toBe(403)
    vi.spyOn(authDependencies, 'findUser').mockResolvedValue({ ...owner, role: 'system_administrator' })
    expect((await request(app).patch('/api/v1/users/22222222-2222-4222-8222-222222222222').set('Authorization', 'Bearer valid').send({ role: 'business_owner' })).status).toBe(403)
    expect(update).not.toHaveBeenCalled()
  })
  it('rejects client-supplied identity fields', async () => {
    vi.spyOn(authDependencies, 'verify').mockResolvedValue({ id, email: owner.email })
    vi.spyOn(authDependencies, 'findUser').mockResolvedValue(owner)
    expect((await request(app).post('/api/v1/users').set('Authorization', 'Bearer valid').send({ email: 'new@example.test', fullName: 'New', role: 'finance_staff', userId: id })).status).toBe(400)
  })
  it('prevents administrators from changing protected accounts', async () => {
    vi.spyOn(authDependencies, 'verify').mockResolvedValue({ id, email: owner.email })
    vi.spyOn(authDependencies, 'findUser').mockResolvedValue({ ...owner, role: 'system_administrator' })
    vi.spyOn(authDependencies, 'listUsers').mockResolvedValue([{ id: '22222222-2222-4222-8222-222222222222', role: 'business_owner' }])
    const update = vi.spyOn(authDependencies, 'updateUser').mockResolvedValue(true)
    const response = await request(app).patch('/api/v1/users/22222222-2222-4222-8222-222222222222').set('Authorization', 'Bearer valid').send({ isActive: false })
    expect(response.status).toBe(403)
    expect(update).not.toHaveBeenCalled()
  })
  it('keeps owner-only operations separate from administrator permissions', async () => {
    const ownerRoute = express()
    ownerRoute.get('/', (req, _res, next) => { req.authUser = { ...owner, role: 'system_administrator' }; next() }, requireOwner, (_req, res) => { res.sendStatus(204) })
    expect((await request(ownerRoute).get('/')).status).toBe(403)
  })
})
