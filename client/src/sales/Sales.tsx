import { useCallback, useEffect, useRef, useState, type ReactNode, type FormEvent, type ChangeEvent } from 'react'
import { calculate } from '../../../server/src/sales/money.js'
import './sales.css'

// Read models returned by the sales API. Directory rows use the fields belonging
// to their resource; invoice details additionally carry their immutable item list.
type Row = {
  customer_id: string; customer_name: string; email: string; phone: string; billing_address: string;
  is_active: boolean; product_id: string; product_name: string; sku: string; category_id: string;
  category_name: string; unit: string; selling_price: string; invoice_id: string; invoice_item_id: string;
  invoice_number: string | null; invoice_status: string; approval_status: string; date_text: string;
  due_text: string; grand_total: string; subtotal: string; discount_amount: string; tax_amount: string;
  discount_percent: string | null; demo_tax_percent: string | null; rejection_reason: string;
  revision: number; items: Row[]; quantity: string; unit_price: string; line_total: string;
}
type Resource = 'customers' | 'products' | 'invoices'
type Api = <T>(path: string, method?: string, body?: unknown, signal?: AbortSignal) => Promise<T>
type Page = { rows: Row[]; more: boolean }
type Policy = { demoTax: string; maxDiscount: string }
type Totals = { subtotal?: string; discount_amount?: string; taxable?: string; tax_amount?: string; grand_total?: string }
type Save = (type: Resource, key: string | undefined, data: unknown) => void
type DirectoryProps = { api: Api; type: Resource; choose: (row: Row) => void; picking?: boolean; selected?: string[] }
type View = { mode?: 'list' | 'view' | 'edit'; type?: Resource; id?: string; notice?: string; row?: Row }
const message = (error: unknown) => error instanceof Error ? error.message : 'Could not load sales data'

const endpoint = import.meta.env.VITE_API_URL || '/api/v1'
const reference = (row: Row) => row.invoice_number || row.invoice_id.slice(0, 8)
const label = (value: string) => value.replaceAll('_', ' ')
const names = {
  customers: 'Customers',
  products: 'Products',
  invoices: 'Invoices',
}
function useData<T>(api: Api, path: string | null, scope: unknown = null) {
  const [result, set] = useState<{scope?: unknown; path?: string; data?: T; error?: string}>({})
  useEffect(() => {
    if (!path) return
    const ctrl = new AbortController()
    const timer = setTimeout(
      () =>
        api<T>(path, undefined, undefined, ctrl.signal)
          .then((data) => {
            if (!ctrl.signal.aborted) set({ scope, path, data })
          })
          .catch((e) => {
            if (!ctrl.signal.aborted) set({ scope, path, error: message(e) })
          }),
      180,
    )
    return () => {
      clearTimeout(timer)
      ctrl.abort()
    }
  }, [api, path, scope])
  return result.scope === scope && result.path === path ? result : {}
}
function Wait({ error }: {error?: string}) {
  return error ? <p role="alert">{error}</p> : <p role="status">Loading…</p>
}
function money(value: string | string[] | null | undefined) {
  if (value == null || value === '—') return '—'
  const [rupees, paise = '00'] = String(value).split('.')
  return (
    '₹' + BigInt(rupees).toLocaleString('en-IN') + '.' + paise.padEnd(2, '0')
  )
}
function NavIcon({ name }: {name: Resource}) {
  const paths = {
    customers:
      'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M17 4a4 4 0 0 1 0 7 M18 15a4 4 0 0 1 4 4v2',
    products:
      'M12 2 2 7v10l10 5 10-5V7L12 2 M2 7l10 5 10-5 M12 12v10 M7 5l10 5',
    invoices: 'M5 3h14v18l-3-2-4 2-4-2-3 2z M9 8h6 M9 12h6',
  }
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="17"
      height="17"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <path d={paths[name]} />
    </svg>
  )
}
function Badge({ children }: {children: ReactNode}) {
  return (
    <span className="badge" data-state={String(children).toLowerCase()}>
      {children}
    </span>
  )
}
function Contact({ row }: {row: Partial<Row>}) {
  return (
    <div className="space-y-1">
      <strong>{row.customer_name}</strong>
      <p>{[row.phone, row.email].filter(Boolean).join(' · ')}</p>
      <p className="whitespace-pre-wrap">{row.billing_address}</p>
    </div>
  )
}
function Directory({ api, type, choose, picking = false, selected = [] }: DirectoryProps) {
  const [filters, set] = useState<Record<string,string>>({})
  const [offset, move] = useState(0)
  const args = new URLSearchParams({ ...filters, offset: String(offset), limit: '10' })
  const { data, error } = useData<Page>(api, type + '?' + args)
  const categories = useData<Row[]>(api, type === 'products' ? 'categories' : null)
  function field(key: string) {
    return {
      value: filters[key] || '',
      onChange: (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        const next = { ...filters }
        if (e.target.value) next[key] = e.target.value
        else delete next[key]
        set(next)
        move(0)
      },
    }
  }
  function options(key: string, title: string, values: string[][]) {
    return (
      <label>
        {title}
        <select {...field(key)}>
          {values.map(([v, t]) => (
            <option value={v} key={v}>
              {t}
            </option>
          ))}
        </select>
      </label>
    )
  }
  const invoice = type === 'invoices',
    product = type === 'products'
  const headers = invoice
    ? [
        'Reference',
        'Customer',
        'Invoice date',
        'Due',
        'Total',
        'Status',
        'Approval',
      ]
    : product
      ? ['SKU', 'Product', 'Category', 'Type', 'Unit', 'Price', 'Status']
      : ['Customer', 'Email', 'Phone', 'Status']
  return (
    <section className="card">
      <div className="flex flex-wrap items-end gap-3 mb-5">
        <label className="grow">
          Search
          <input
            type="search"
            placeholder={
              invoice
                ? 'Customer or reference'
                : product
                  ? 'Product or SKU'
                  : 'Name, email or phone'
            }
            {...field('search')}
          />
        </label>
        {product &&
          options('category', 'Category', [
            ['', 'All categories'],
            ...(categories.data || []).map((c) => [
              c.category_id,
              c.category_name,
            ]),
          ])}
        {categories.error && <Wait error={categories.error} />}
        {invoice && (
          <>
            {options('status', 'Status', [
              ['', 'All statuses'],
              ...['draft', 'submitted', 'approved', 'issued', 'cancelled'].map(
                (v) => [v, label(v)],
              ),
            ])}
            {options('approval', 'Approval', [
              ['', 'All approvals'],
              ...['not_submitted', 'pending', 'approved', 'rejected'].map(
                (v) => [v, label(v)],
              ),
            ])}
            <label>
              From
              <input type="date" {...field('from')} />
            </label>
            <label>
              To
              <input type="date" {...field('to')} />
            </label>
            {options('sort', 'Sort', [
              ['', 'Newest'],
              ['oldest', 'Oldest'],
              ['total', 'Highest total'],
            ])}
          </>
        )}
      </div>
      {!data ? (
        <Wait error={error} />
      ) : !data.rows.length ? (
        <p>No matching records.</p>
      ) : (
        <div className="overflow-x-auto">
          <table>
            <thead>
              <tr>
                {headers.map((h) => (
                  <th key={h}>{h}</th>
                ))}
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => {
                const id = r.invoice_id || r.product_id || r.customer_id
                const cells = invoice
                  ? [
                      reference(r),
                      r.customer_name,
                      r.date_text,
                      r.due_text,
                      money(r.grand_total),
                      label(r.invoice_status),
                      label(r.approval_status),
                    ]
                  : [
                      ...(product
                        ? [
                            r.sku,
                            r.product_name,
                            r.category_name,
                            'Goods',
                            r.unit,
                            money(r.selling_price),
                          ]
                        : [r.customer_name, r.email, r.phone]),
                      r.is_active ? 'Active' : 'Inactive',
                    ]
                const added = selected.includes(id)
                return (
                  <tr key={id}>
                    {cells.map((v, i) => (
                      <td key={headers[i]}>
                        {i === cells.length - 1 || (invoice && i === 5) ? (
                          <Badge>{v}</Badge>
                        ) : (
                          v || '—'
                        )}
                      </td>
                    ))}
                    <td>
                      <button
                        type="button"
                        disabled={picking && (!r.is_active || added)}
                        onClick={() => choose(r)}
                      >
                        {picking ? (added ? 'Added' : 'Select') : 'View'}
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex items-center justify-end gap-3 mt-5">
        <button
          type="button"
          disabled={!offset}
          onClick={() => move(offset - 10)}
        >
          Previous
        </button>
        Page {offset / 10 + 1}
        <button
          type="button"
          disabled={!data?.more}
          onClick={() => move(offset + 10)}
        >
          Next
        </button>
      </div>
    </section>
  )
}
function Picker({ close, ...props }: DirectoryProps & {close: () => void}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = dialog.current
    el?.showModal()
    return () => el?.close()
  }, [])
  return (
    <dialog ref={dialog} aria-label={names[props.type]} onCancel={close}>
      <div className="flex items-center justify-between p-4">
        <h2>{names[props.type]}</h2>
        <button type="button" onClick={close}>
          Done
        </button>
      </div>
      <Directory {...props} picking />
    </dialog>
  )
}
function Customer({ row = {}, save, busy, dirty }: {row?: Partial<Row>; save: Save; busy: boolean; dirty: () => void}) {
  return (
    <form
      className="card grid gap-4 max-w-2xl"
      onChange={dirty}
      onSubmit={(e) => {
        e.preventDefault()
        const fields = new FormData(e.currentTarget)
        save('customers', row.customer_id, {
          ...Object.fromEntries(fields),
          is_active: fields.has('is_active'),
        })
      }}
    >
      <label>
        Customer name
        <input
          name="customer_name"
          defaultValue={row.customer_name}
          required
          maxLength={150}
          pattern=".*[^ ].*"
        />
      </label>
      <label>
        Email
        <input
          type="email"
          name="email"
          defaultValue={row.email}
          maxLength={150}
        />
      </label>
      <label>
        Phone
        <input
          name="phone"
          type="tel"
          pattern={String.raw`[+0-9 \(\)\-]{7,30}`}
          defaultValue={row.phone}
          maxLength={30}
        />
      </label>
      <label>
        Billing address
        <textarea
          name="billing_address"
          defaultValue={row.billing_address}
          maxLength={2000}
        />
      </label>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          name="is_active"
          defaultChecked={row.is_active ?? true}
        />
        Active customer
      </label>
      <button disabled={busy} className="primary">
        Save customer
      </button>
    </form>
  )
}
function Summary({ totals }: {totals?: Totals}) {
  return (
    <aside aria-live="polite" className="card self-start summary">
      <h2>Invoice summary</h2>
      {Object.entries({
        subtotal: 'Subtotal',
        discount_amount: 'Discount',
        taxable: 'Taxable amount',
        tax_amount: 'Tax (pending approval)',
        grand_total: 'Grand total',
      }).map(([key, text]) => (
        <div
          key={key}
          className="flex justify-between gap-4 py-3 border-b border-stone-200 last:border-none last:text-lg last:font-bold"
        >
          <span>{text}</span>
          <span>{money(totals?.[key as keyof Totals])}</span>
        </div>
      ))}
    </aside>
  )
}
function Editor({ api, row, save, dirty, busy }: {api: Api; row?: Row; save: Save; dirty: () => void; busy: boolean}) {
  const [customer, pick] = useState(row?.customer_id ? row : null)
  const [items, change] = useState(row?.items || [])
  const [discount, set] = useState(row?.discount_percent || '0')
  const [modal, show] = useState<'customers' | 'products' | null>(null)
  const { data: policy, error } = useData<Policy>(api, 'invoices/policy')
  const [date, setDate] = useState(
    row?.date_text || new Date().toLocaleDateString('sv-SE'),
  )
  if (!policy) return <Wait error={error} />
  let totals: ReturnType<typeof calculate> | undefined, problem: string | undefined
  try {
    if (Number(discount) > Number(policy.maxDiscount))
      throw Error('Discount exceeds the ' + policy.maxDiscount + '% limit.')
    totals = calculate(items, discount, policy.demoTax)
  } catch (e) {
    problem = message(e)
  }
  function update(next: Row[]) {
    change(next)
    dirty()
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const due = new FormData(e.currentTarget).get('due')
    save('invoices', row?.invoice_id, {
      customer_id: customer!.customer_id,
      invoice_date: date,
      due_date: due || null,
      revision: row?.revision,
      discount_percent: discount,
      demo_tax_percent: policy!.demoTax,
      items: items.map(({ product_id, quantity }) => ({
        product_id,
        quantity,
      })),
    })
  }
  return (
    <form onSubmit={submit} onChange={dirty}>
      <fieldset
        disabled={busy}
        className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_280px]"
      >
        <section className="card grid gap-4 min-w-0">
          <div className="flex justify-between items-center">
            <h2>Invoice details</h2>
            <Badge>Draft</Badge>
          </div>
          <button type="button" onClick={() => show('customers')}>
            {customer ? 'Change customer' : 'Select customer'}
          </button>
          {customer && <Contact row={customer} />}
          <div className="flex flex-wrap gap-3">
            <label>
              Invoice date
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </label>
            <label>
              Due date
              <input
                type="date"
                name="due"
                min={date}
                defaultValue={row?.due_text}
              />
            </label>
          </div>
          <h2>Line items</h2>
          {!items.length && <p>Add a product to start.</p>}
          {items.map((item, i) => (
            <div
              className="flex flex-wrap gap-4 items-center border-b border-stone-200 pb-3"
              key={item.product_id}
            >
              <div className="grow">
                <strong>{item.product_name}</strong>
                <p>
                  {item.sku} · {'Goods'} ·{' '}
                  {money(item.unit_price)} {item.unit && ' / ' + item.unit}
                </p>
              </div>
              <label>
                Quantity
                <input
                  style={{ width: '7rem' }}
                  aria-label={'Quantity for ' + item.product_name}
                  type="number"
                  required
                  min="0.001"
                  step="0.001"
                  value={item.quantity}
                  onChange={(e) =>
                    update(
                      items.map((line, j) =>
                        j === i ? { ...line, quantity: e.target.value } : line,
                      ),
                    )
                  }
                />
              </label>
              <strong>{money(totals?.lines[i])}</strong>
              <button
                type="button"
                onClick={() => update(items.filter((_, j) => i !== j))}
              >
                Remove
              </button>
            </div>
          ))}
          <button type="button" onClick={() => show('products')}>
            + Add products
          </button>
          <div className="flex items-center flex-wrap gap-4">
            <label>
              Discount (%)
              <input
                type="number"
                value={discount}
                min="0"
                max={policy.maxDiscount}
                disabled={policy.maxDiscount === '0'}
                required
                step="0.01"
                onChange={(e) => set(e.target.value)}
              />
            </label>
            <p>
              Discount limit {policy.maxDiscount}% · Tax (pending approval) {policy.demoTax}%
              after discount
            </p>
          </div>
          {problem && <p role="alert">{problem}</p>}
          <button
            className="primary"
            disabled={!customer || !items.length || !!problem}
          >
            Save draft and preview
          </button>
        </section>
        <Summary totals={totals} />
      </fieldset>
      {modal && (
        <Picker
          api={api}
          type={modal}
          close={() => show(null)}
          selected={items.map((i) => i.product_id)}
          choose={(r) => {
            if (modal === 'customers') {
              pick(r)
              dirty()
              show(null)
            } else
              update([
                ...items,
                { ...r, quantity: '1', unit_price: r.selling_price },
              ])
          }}
        />
      )}
    </form>
  )
}
function Preview({ row, type, can, edit, busy, submit }: {row: Row; type: Resource; can: (permission: string) => boolean; edit: () => void; busy: boolean; submit: (row: Row) => void}) {
  if (type === 'customers')
    return (
      <section className="card grid gap-4">
        <Contact row={row} />
        <p>{row.is_active ? 'Active' : 'Inactive'}</p>
        {can('customers.write') && (
          <button onClick={edit}>Edit customer</button>
        )}
      </section>
    )
  if (type === 'products')
    return (
      <section className="card grid gap-3">
        <h2>{row.product_name}</h2>
        <p>
          {row.sku} · {row.category_name} ·{' '}
          {'Physical product'}
        </p>
        <p>
          Selling price {money(row.selling_price)} {row.unit}
        </p>
        <p>{row.is_active ? 'Active' : 'Inactive'}</p>
      </section>
    )
  const draft =
    row.invoice_status === 'draft' &&
    row.approval_status === 'not_submitted' &&
    row.discount_percent !== null
  return (
    <div className="grid xl:grid-cols-[minmax(0,1fr)_310px] gap-5">
      <section className="card grid gap-5">
        <h2>
          Invoice {reference(row)} · {label(row.invoice_status)}
        </h2>
        <p>
          Approval <Badge>{label(row.approval_status)}</Badge>
        </p>
        {row.approval_status === 'rejected' && (
          <p role="alert">{row.rejection_reason} · Awaiting return to draft.</p>
        )}
        <Contact row={row} />
        <p>
          Invoice date {row.date_text} · Due {row.due_text || '—'}
        </p>
        <div className="overflow-auto">
          <table>
            <thead>
              <tr>
                <th>Item</th>
                <th>Quantity</th>
                <th>Price</th>
                <th>Amount</th>
              </tr>
            </thead>
            <tbody>
              {row.items.map((i) => (
                <tr key={i.invoice_item_id}>
                  <td>
                    {i.product_name} · {i.sku}
                  </td>
                  <td>{i.quantity}</td>
                  <td>{money(i.unit_price)}</td>
                  <td>{money(i.line_total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          Discount {row.discount_percent ?? '—'}% · Tax (pending approval){' '}
          {row.demo_tax_percent ?? '—'}%
        </p>
        <div className="flex flex-wrap gap-3">
          {draft && can('invoices.write') && (
            <button disabled={busy} onClick={edit}>
              Edit draft
            </button>
          )}
          {draft && can('invoices.submit') && (
            <button
              className="primary"
              disabled={busy}
              onClick={() => {
                if (
                  window.confirm(
                    'Submit this invoice for owner approval? Editing will be locked.',
                  )
                )
                  submit(row)
              }}
            >
              Submit for approval
            </button>
          )}
        </div>
      </section>
      <Summary
        totals={{
          ...row,
          taxable:
            row.discount_percent == null
              ? '—'
              : calculate(row.items, row.discount_percent ?? '0', row.demo_tax_percent ?? '0')
                  .taxable,
        }}
      />
    </div>
  )
}
export default function Sales({ token, signOut }: {token: string; signOut: () => void}) {
  const api = useCallback(
    async <T,>(path: string, method = 'GET', body?: unknown, signal?: AbortSignal): Promise<T> => {
      const response = await fetch(endpoint + '/' + path, {
        method,
        signal,
        headers: {
          Authorization: 'Bearer ' + token,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      })
      const json = await response.json().catch(() => null)
      if (!response.ok || !json)
        throw Error(json?.error?.message || 'Could not load sales data')
      return json.data
    },
    [token],
  )
  const { data: user, error } = useData<{permissions: string[]; fullName: string}>(api, 'auth/me')
  const can = (p: string) => user?.permissions.includes(p) ?? false
  const tabs = (Object.keys(names) as Resource[]).filter(
    (t) =>
      can(t + '.read') &&
      (t !== 'invoices' || (can('customers.read') && can('products.read'))),
  )
  const [view, setView] = useState<View>({})
  const [busy, lock] = useState(false)
  const [failure, warn] = useState('')
  const dirty = useRef(false)
  useEffect(() => {
    function protect(e: BeforeUnloadEvent) {
      if (dirty.current) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', protect)
    return () => window.removeEventListener('beforeunload', protect)
  }, [])
  const { mode = 'list', type = tabs[0], id, notice } = view
  const details = useData<Row>(api, id ? type + '/' + id : null, view)
  if (!user) return <Wait error={error} />
  function leave() {
    return (
      !busy && (!dirty.current || window.confirm('Discard unsaved changes?'))
    )
  }
  function go(next: View) {
    if (leave()) {
      dirty.current = false
      warn('')
      setView(next)
    }
  }
  async function write(path: string, method: string, body: unknown, next: View) {
    if (busy) return
    lock(true)
    warn('')
    try {
      const row = await api<Row>(path, method, body)
      dirty.current = false
      setView({ ...next, mode: 'view', row })
    } catch (e) {
      warn(message(e))
    } finally {
      lock(false)
    }
  }
  const row = view.row || details.data
  const props = {
    api,
    type,
    row,
    busy,
    dirty: () => {
      dirty.current = true
    },
    can,
    edit: () => go({ type, mode: 'edit', row }),
    submit: (r: Row) =>
      write(
        'invoices/' + r.invoice_id + '/submit',
        'POST',
        { revision: r.revision },
        { type, notice: 'Submitted for owner approval.' },
      ),
    save: (t: Resource, key: string | undefined, data: unknown) =>
      write(t + (key ? '/' + key : ''), key ? 'PATCH' : 'POST', data, {
        type: t,
        notice:
          t === 'customers'
            ? 'Customer saved.'
            : 'Draft saved. Check the final prices before submitting.',
      }),
  }
  return (
    <div className="sales min-h-screen md:grid md:grid-cols-[205px_minmax(0,1fr)]">
      <nav className="flex flex-wrap md:flex-col items-stretch gap-2 p-4 md:p-6">
        <h2 className="w-full md:mb-7">
          <span className="logo">V</span> VHIR
        </h2>
        {tabs.map((t) => (
          <button
            key={t}
            aria-pressed={t === type}
            onClick={() => go({ type: t })}
          >
            <NavIcon name={t} />
            {names[t]}
          </button>
        ))}
        <p className="mt-auto pt-4 font-semibold">{user.fullName}</p>
        <button
          onClick={() => {
            if (leave()) {
              dirty.current = false
              signOut()
            }
          }}
        >
          Sign out
        </button>
      </nav>
      <main className="min-w-0 px-4 py-7 lg:px-9 lg:py-6">
        <p className="trail">
          Workspace <span>/</span> Sales &amp; billing
        </p>
        {!tabs.includes(type) ? (
          <p>No sales permissions assigned.</p>
        ) : (
          <>
            <div className="flex items-center gap-4 justify-between flex-wrap mb-6">
              <h1>
                {mode === 'list'
                  ? names[type]
                  : mode === 'view'
                    ? type === 'invoices'
                      ? 'Invoice preview'
                      : 'Details'
                    : (row ? 'Edit ' : 'Create ') +
                      (type === 'customers' ? 'customer' : 'invoice draft')}
              </h1>
              {mode === 'list' ? (
                type !== 'products' &&
                can(type + '.write') && (
                  <button
                    className="primary"
                    onClick={() => go({ type, mode: 'edit' })}
                  >
                    + {type === 'customers' ? 'Add customer' : 'Create invoice'}
                  </button>
                )
              ) : (
                <button onClick={() => go({ type })}>Back to {type}</button>
              )}
            </div>
            {failure && <p role="alert">{failure}</p>}
            {notice && <p role="status">{notice}</p>}
            {mode === 'list' ? (
              <Directory
                key={type}
                api={api}
                type={type!}
                choose={(r) =>
                  go({ type, mode: 'view', id: type === 'customers' ? r.customer_id : type === 'products' ? r.product_id : r.invoice_id })
                }
              />
            ) : id && !row ? (
              <Wait error={details.error} />
            ) : mode === 'view' ? (
              <Preview {...props} row={row!} type={type!} />
            ) : type === 'customers' ? (
              <Customer {...props} />
            ) : (
              <Editor {...props} />
            )}
          </>
        )}
      </main>
    </div>
  )
}
