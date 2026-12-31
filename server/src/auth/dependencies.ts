import { supabase } from '../config/supabase.js'
import { runtimePool } from '../config/runtime-database.js'
import { authAdmin } from '../config/auth-admin.js'
import type { AuthenticatedUser } from './types.js'

export const authDependencies = {
  async verify(token: string) {
  if (!supabase) {
    console.error('Backend Supabase client is missing')
    throw new Error('Supabase Auth is not configured')
  }

  const { data, error } = await supabase.auth.getUser(token)

console.log('AUTH ERROR DETAILS:', JSON.stringify(error, null, 2))

  if (error) {
    console.error('AUTH VERIFY FAILED:', error.message, error.status)
    return null
  }

  console.log('AUTH VERIFY SUCCESS:', data.user?.id)

  if (!data.user) return null

  return {
    id: data.user.id,
    email: data.user.email ?? null
  }
},
  async findUser(id: string, email: string | null): Promise<AuthenticatedUser | null> {
    if (!runtimePool) throw new Error('Runtime database is not configured')
    const result = await runtimePool.query(`SELECT u.user_id, u.full_name, u.is_active, r.role_name,
      COALESCE(array_agg(p.permission_name) FILTER (WHERE p.permission_name IS NOT NULL), '{}') AS permissions
      FROM public.users u JOIN public.roles r ON r.role_id = u.role_id
      LEFT JOIN public.role_permissions rp ON rp.role_id = r.role_id
      LEFT JOIN public.permissions p ON p.permission_id = rp.permission_id
      WHERE u.user_id = $1 GROUP BY u.user_id, r.role_name`, [id])
    const row = result.rows[0]
    if (!row?.is_active) return null
    return { id, email, fullName: row.full_name, role: row.role_name, permissions: row.permissions }
  },
  async listUsers() {
    if (!runtimePool) throw new Error('Runtime database is not configured')
    const result = await runtimePool.query('SELECT u.user_id AS id, u.full_name AS "fullName", u.is_active AS "isActive", r.role_name AS role FROM public.users u JOIN public.roles r ON r.role_id = u.role_id ORDER BY u.created_at')
    return result.rows
  },
  async provision(email: string, fullName: string, role: string) {
    if (!authAdmin || !runtimePool) throw new Error('Provisioning is not configured')
    const { data, error } = await authAdmin.auth.admin.inviteUserByEmail(email)
    if (error || !data.user) throw new Error('Auth invitation failed')
    try {
      await runtimePool.query('INSERT INTO public.users (user_id, full_name, role_id) SELECT $1, $2, role_id FROM public.roles WHERE role_name = $3', [data.user.id, fullName, role])
    } catch (cause) {
      // An invited Auth identity can remain; administrators must reconcile it manually.
      throw new Error('Invitation created but application provisioning failed; reconcile the Auth identity', { cause })
    }
    return { id: data.user.id, fullName, role, isActive: true }
  },
  async updateUser(actor: AuthenticatedUser, id: string, changes: { role?: string; isActive?: boolean; fullName?: string }) {
    if (!runtimePool) throw new Error('Runtime database is not configured')
    const result = await runtimePool.query(`UPDATE public.users SET
      role_id = CASE WHEN $2::text IS NULL THEN role_id ELSE (SELECT role_id FROM public.roles WHERE role_name = $2) END,
      is_active = COALESCE($3::boolean, is_active), full_name = COALESCE($4::text, full_name)
      WHERE user_id = $1 AND (user_id <> $5 OR ($2::text IS NULL AND $3::boolean IS DISTINCT FROM false))
      AND ($6::boolean OR (SELECT role_name FROM public.roles WHERE role_id = users.role_id)
        NOT IN ('business_owner', 'system_administrator'))
      AND ($6::boolean OR $2::text IS NULL OR $2 NOT IN ('business_owner', 'system_administrator'))
      RETURNING user_id`, [id, changes.role ?? null, changes.isActive ?? null, changes.fullName ?? null, actor.id, actor.role === 'business_owner'])
    return result.rowCount === 1
  },
}
