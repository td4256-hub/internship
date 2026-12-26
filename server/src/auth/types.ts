export const roleNames = ['business_owner', 'system_administrator', 'sales_billing_staff', 'purchase_staff', 'inventory_staff', 'finance_staff'] as const
export type RoleName = typeof roleNames[number]
export type AuthenticatedUser = { id: string; email: string | null; fullName: string; role: RoleName; permissions: string[] }
