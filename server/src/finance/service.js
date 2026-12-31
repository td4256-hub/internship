
import { financeStore } from './store.js'

export const financeService = {
  dashboard: () => financeStore.dashboard(),

  payments: () => financeStore.payments(),

  outstanding: () => financeStore.outstanding(),

  reports: () => financeStore.reports(),

  notifications: () => financeStore.notifications(),

  recordPayment: (req) =>
    financeStore.recordPayment(req.authUser.id, req.body),
}
