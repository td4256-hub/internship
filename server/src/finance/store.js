
import { connection, one, transaction, withSalesActor, fail } from '../sales/store.js'
import { z } from 'zod'

const id = z.uuid().transform(v => v.toLowerCase())

const paymentInput = z.strictObject({
  invoice_id: id,
  amount: z.coerce.number().positive().finite(),
  payment_date: z.coerce.date().optional(),
  idempotency_key: id,
})

export const financeStore = {
  dashboard: async () => {
    return one(connection(), `
      SELECT
        count(*) FILTER (WHERE i.payment_status = 'unpaid') AS unpaid_invoices,
        count(*) FILTER (WHERE i.payment_status = 'partially_paid') AS partial_invoices,
        count(*) FILTER (WHERE i.payment_status = 'paid') AS paid_invoices,
        coalesce(sum(o.outstanding_amount), 0) AS total_outstanding
      FROM public.invoices i
      JOIN public.invoice_outstanding o USING (invoice_id)
      WHERE i.invoice_status = 'issued'
    `, [])
  },

  payments: async () => {
    return (await connection().query(`
      SELECT
        p.payment_id,
        p.invoice_id,
        c.customer_name,
        p.amount,
        p.payment_date,
        p.payment_status,
        p.recorded_by
      FROM public.payments p
      JOIN public.invoices i USING (invoice_id)
      JOIN public.customers c USING (customer_id)
      ORDER BY p.payment_date DESC, p.payment_id DESC
      LIMIT 100
    `)).rows
  },

  outstanding: async () => {
    return (await connection().query(`
      SELECT
        i.invoice_id,
        i.invoice_date,
        i.due_date,
        i.grand_total,
        i.payment_status,
        o.paid_amount,
        o.outstanding_amount,
        c.customer_name
      FROM public.invoices i
      JOIN public.invoice_outstanding o USING (invoice_id)
      JOIN public.customers c USING (customer_id)
      WHERE i.invoice_status = 'issued'
        AND o.outstanding_amount > 0
      ORDER BY i.due_date NULLS LAST, i.invoice_date DESC
      LIMIT 100
    `)).rows
  },

  recordPayment: async (actor, raw) => {
  const input = paymentInput.parse(raw)

  return withSalesActor(actor, async () => {
    return transaction(async db => {
      const result = await db.query(`
        SELECT *
        FROM public.vhir_record_customer_payment(
          $1::uuid,
          $2::numeric,
          $3::timestamptz,
          $4::uuid
        )
      `, [
        input.invoice_id,
        input.amount.toFixed(2),
        input.payment_date ?? new Date(),
        input.idempotency_key,
      ])

      return result.rows[0]
    })
  })
},

  reports: async () => {
    return one(connection(), `
      WITH payment_summary AS (
        SELECT
          coalesce(sum(amount), 0) AS confirmed_payments,
          count(DISTINCT invoice_id) AS invoices_with_payments
        FROM public.payments
        WHERE payment_status = 'confirmed'
      ),
      receivable_summary AS (
        SELECT coalesce(sum(o.outstanding_amount), 0) AS receivables
        FROM public.invoice_outstanding o
        JOIN public.invoices i USING (invoice_id)
        WHERE i.invoice_status = 'issued'
      )
      SELECT
        p.confirmed_payments,
        p.invoices_with_payments,
        r.receivables
      FROM payment_summary p
      CROSS JOIN receivable_summary r
    `, [])
  },

  notifications: async () => {
    return (await connection().query(`
      SELECT
        invoice_id,
        grand_total,
        paid_amount,
        outstanding_amount
      FROM public.invoice_outstanding
      WHERE outstanding_amount > 0
      ORDER BY outstanding_amount DESC
      LIMIT 20
    `)).rows
  },
}
