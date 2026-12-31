import { authDependencies } from './dependencies.js'
export const userService = {
  list: () => authDependencies.listUsers(),
  create: (email, fullName, role) => authDependencies.provision(email, fullName, role),
  async update(actor, id, changes) {
    if (actor.id === id && (changes.role !== undefined || changes.isActive === false)) return { forbidden: true }
    if (actor.role !== 'business_owner' && (changes.role === 'business_owner' || changes.role === 'system_administrator')) return { forbidden: true }
    if (actor.role !== 'business_owner') {
      const users = await authDependencies.listUsers()
      const target = users.find(user => user.id === id)
      if (target?.role === 'business_owner' || target?.role === 'system_administrator') return { forbidden: true }
    }
    return { updated: await authDependencies.updateUser(actor, id, changes) }
  },
}
