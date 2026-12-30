import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useCallback, useEffect, useRef, useState } from 'react';
import { calculate } from '../../../server/src/sales/money.js';
import './sales.css';
const message = (error) => error instanceof Error ? error.message : 'Could not load sales data';
const endpoint = import.meta.env.VITE_API_URL || '/api/v1';
const reference = (row) => row.invoice_number || row.invoice_id.slice(0, 8);
const label = (value) => value.replaceAll('_', ' ');
const names = {
    customers: 'Customers',
    products: 'Products',
    invoices: 'Invoices',
};
function useData(api, path, scope = null) {
    const [result, set] = useState({});
    useEffect(() => {
        if (!path)
            return;
        const ctrl = new AbortController();
        const timer = setTimeout(() => api(path, undefined, undefined, ctrl.signal)
            .then((data) => {
            if (!ctrl.signal.aborted)
                set({ scope, path, data });
        })
            .catch((e) => {
            if (!ctrl.signal.aborted)
                set({ scope, path, error: message(e) });
        }), 180);
        return () => {
            clearTimeout(timer);
            ctrl.abort();
        };
    }, [api, path, scope]);
    return result.scope === scope && result.path === path ? result : {};
}
function Wait({ error }) {
    return error ? _jsx("p", { role: "alert", children: error }) : _jsx("p", { role: "status", children: "Loading\u2026" });
}
function money(value) {
    if (value == null || value === '—')
        return '—';
    const [rupees, paise = '00'] = String(value).split('.');
    return ('₹' + BigInt(rupees).toLocaleString('en-IN') + '.' + paise.padEnd(2, '0'));
}
function NavIcon({ name }) {
    const paths = {
        customers: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M17 4a4 4 0 0 1 0 7 M18 15a4 4 0 0 1 4 4v2',
        products: 'M12 2 2 7v10l10 5 10-5V7L12 2 M2 7l10 5 10-5 M12 12v10 M7 5l10 5',
        invoices: 'M5 3h14v18l-3-2-4 2-4-2-3 2z M9 8h6 M9 12h6',
    };
    return (_jsx("svg", { "aria-hidden": "true", viewBox: "0 0 24 24", width: "17", height: "17", fill: "none", stroke: "currentColor", strokeWidth: "1.8", strokeLinejoin: "round", strokeLinecap: "round", children: _jsx("path", { d: paths[name] }) }));
}
function Badge({ children }) {
    return (_jsx("span", { className: "badge", "data-state": String(children).toLowerCase(), children: children }));
}
function Contact({ row }) {
    return (_jsxs("div", { className: "space-y-1", children: [_jsx("strong", { children: row.customer_name }), _jsx("p", { children: [row.phone, row.email].filter(Boolean).join(' · ') }), _jsx("p", { className: "whitespace-pre-wrap", children: row.billing_address })] }));
}
function Directory({ api, type, choose, picking = false, selected = [] }) {
    const [filters, set] = useState({});
    const [offset, move] = useState(0);
    const args = new URLSearchParams({ ...filters, offset: String(offset), limit: '10' });
    const { data, error } = useData(api, type + '?' + args);
    const categories = useData(api, type === 'products' ? 'categories' : null);
    function field(key) {
        return {
            value: filters[key] || '',
            onChange: (e) => {
                const next = { ...filters };
                if (e.target.value)
                    next[key] = e.target.value;
                else
                    delete next[key];
                set(next);
                move(0);
            },
        };
    }
    function options(key, title, values) {
        return (_jsxs("label", { children: [title, _jsx("select", { ...field(key), children: values.map(([v, t]) => (_jsx("option", { value: v, children: t }, v))) })] }));
    }
    const invoice = type === 'invoices', product = type === 'products';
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
            : ['Customer', 'Email', 'Phone', 'Status'];
    return (_jsxs("section", { className: "card", children: [_jsxs("div", { className: "flex flex-wrap items-end gap-3 mb-5", children: [_jsxs("label", { className: "grow", children: ["Search", _jsx("input", { type: "search", placeholder: invoice
                                    ? 'Customer or reference'
                                    : product
                                        ? 'Product or SKU'
                                        : 'Name, email or phone', ...field('search') })] }), product &&
                        options('category', 'Category', [
                            ['', 'All categories'],
                            ...(categories.data || []).map((c) => [
                                c.category_id,
                                c.category_name,
                            ]),
                        ]), categories.error && _jsx(Wait, { error: categories.error }), invoice && (_jsxs(_Fragment, { children: [options('status', 'Status', [
                                ['', 'All statuses'],
                                ...['draft', 'submitted', 'approved', 'issued', 'cancelled'].map((v) => [v, label(v)]),
                            ]), options('approval', 'Approval', [
                                ['', 'All approvals'],
                                ...['not_submitted', 'pending', 'approved', 'rejected'].map((v) => [v, label(v)]),
                            ]), _jsxs("label", { children: ["From", _jsx("input", { type: "date", ...field('from') })] }), _jsxs("label", { children: ["To", _jsx("input", { type: "date", ...field('to') })] }), options('sort', 'Sort', [
                                ['', 'Newest'],
                                ['oldest', 'Oldest'],
                                ['total', 'Highest total'],
                            ])] }))] }), !data ? (_jsx(Wait, { error: error })) : !data.rows.length ? (_jsx("p", { children: "No matching records." })) : (_jsx("div", { className: "overflow-x-auto", children: _jsxs("table", { children: [_jsx("thead", { children: _jsxs("tr", { children: [headers.map((h) => (_jsx("th", { children: h }, h))), _jsx("th", { children: "Action" })] }) }), _jsx("tbody", { children: data.rows.map((r) => {
                                const id = r.invoice_id || r.product_id || r.customer_id;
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
                                    ];
                                const added = selected.includes(id);
                                return (_jsxs("tr", { children: [cells.map((v, i) => (_jsx("td", { children: i === cells.length - 1 || (invoice && i === 5) ? (_jsx(Badge, { children: v })) : (v || '—') }, headers[i]))), _jsx("td", { children: _jsx("button", { type: "button", disabled: picking && (!r.is_active || added), onClick: () => choose(r), children: picking ? (added ? 'Added' : 'Select') : 'View' }) })] }, id));
                            }) })] }) })), _jsxs("div", { className: "flex items-center justify-end gap-3 mt-5", children: [_jsx("button", { type: "button", disabled: !offset, onClick: () => move(offset - 10), children: "Previous" }), "Page ", offset / 10 + 1, _jsx("button", { type: "button", disabled: !data?.more, onClick: () => move(offset + 10), children: "Next" })] })] }));
}
function Picker({ close, ...props }) {
    const dialog = useRef(null);
    useEffect(() => {
        const el = dialog.current;
        el?.showModal();
        return () => el?.close();
    }, []);
    return (_jsxs("dialog", { ref: dialog, "aria-label": names[props.type], onCancel: close, children: [_jsxs("div", { className: "flex items-center justify-between p-4", children: [_jsx("h2", { children: names[props.type] }), _jsx("button", { type: "button", onClick: close, children: "Done" })] }), _jsx(Directory, { ...props, picking: true })] }));
}
function Customer({ row = {}, save, busy, dirty }) {
    return (_jsxs("form", { className: "card grid gap-4 max-w-2xl", onChange: dirty, onSubmit: (e) => {
            e.preventDefault();
            const fields = new FormData(e.currentTarget);
            save('customers', row.customer_id, {
                ...Object.fromEntries(fields),
                is_active: fields.has('is_active'),
            });
        }, children: [_jsxs("label", { children: ["Customer name", _jsx("input", { name: "customer_name", defaultValue: row.customer_name, required: true, maxLength: 150, pattern: ".*[^ ].*" })] }), _jsxs("label", { children: ["Email", _jsx("input", { type: "email", name: "email", defaultValue: row.email, maxLength: 150 })] }), _jsxs("label", { children: ["Phone", _jsx("input", { name: "phone", type: "tel", pattern: String.raw `[+0-9 \(\)\-]{7,30}`, defaultValue: row.phone, maxLength: 30 })] }), _jsxs("label", { children: ["Billing address", _jsx("textarea", { name: "billing_address", defaultValue: row.billing_address, maxLength: 2000 })] }), _jsxs("label", { className: "flex items-center gap-2", children: [_jsx("input", { type: "checkbox", name: "is_active", defaultChecked: row.is_active ?? true }), "Active customer"] }), _jsx("button", { disabled: busy, className: "primary", children: "Save customer" })] }));
}
function Summary({ totals }) {
    return (_jsxs("aside", { "aria-live": "polite", className: "card self-start summary", children: [_jsx("h2", { children: "Invoice summary" }), Object.entries({
                subtotal: 'Subtotal',
                discount_amount: 'Discount',
                taxable: 'Taxable amount',
                tax_amount: 'Tax (pending approval)',
                grand_total: 'Grand total',
            }).map(([key, text]) => (_jsxs("div", { className: "flex justify-between gap-4 py-3 border-b border-stone-200 last:border-none last:text-lg last:font-bold", children: [_jsx("span", { children: text }), _jsx("span", { children: money(totals?.[key]) })] }, key)))] }));
}
function Editor({ api, row, save, dirty, busy }) {
    const [customer, pick] = useState(row?.customer_id ? row : null);
    const [items, change] = useState(row?.items || []);
    const [discount, set] = useState(row?.discount_percent || '0');
    const [modal, show] = useState(null);
    const { data: policy, error } = useData(api, 'invoices/policy');
    const [date, setDate] = useState(row?.date_text || new Date().toLocaleDateString('sv-SE'));
    if (!policy)
        return _jsx(Wait, { error: error });
    let totals, problem;
    try {
        if (Number(discount) > Number(policy.maxDiscount))
            throw Error('Discount exceeds the ' + policy.maxDiscount + '% limit.');
        totals = calculate(items, discount, policy.demoTax);
    }
    catch (e) {
        problem = message(e);
    }
    function update(next) {
        change(next);
        dirty();
    }
    function submit(e) {
        e.preventDefault();
        const due = new FormData(e.currentTarget).get('due');
        save('invoices', row?.invoice_id, {
            customer_id: customer.customer_id,
            invoice_date: date,
            due_date: due || null,
            revision: row?.revision,
            discount_percent: discount,
            demo_tax_percent: policy.demoTax,
            items: items.map(({ product_id, quantity }) => ({
                product_id,
                quantity,
            })),
        });
    }
    return (_jsxs("form", { onSubmit: submit, onChange: dirty, children: [_jsxs("fieldset", { disabled: busy, className: "grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_280px]", children: [_jsxs("section", { className: "card grid gap-4 min-w-0", children: [_jsxs("div", { className: "flex justify-between items-center", children: [_jsx("h2", { children: "Invoice details" }), _jsx(Badge, { children: "Draft" })] }), _jsx("button", { type: "button", onClick: () => show('customers'), children: customer ? 'Change customer' : 'Select customer' }), customer && _jsx(Contact, { row: customer }), _jsxs("div", { className: "flex flex-wrap gap-3", children: [_jsxs("label", { children: ["Invoice date", _jsx("input", { type: "date", required: true, value: date, onChange: (e) => setDate(e.target.value) })] }), _jsxs("label", { children: ["Due date", _jsx("input", { type: "date", name: "due", min: date, defaultValue: row?.due_text })] })] }), _jsx("h2", { children: "Line items" }), !items.length && _jsx("p", { children: "Add a product to start." }), items.map((item, i) => (_jsxs("div", { className: "flex flex-wrap gap-4 items-center border-b border-stone-200 pb-3", children: [_jsxs("div", { className: "grow", children: [_jsx("strong", { children: item.product_name }), _jsxs("p", { children: [item.sku, " \u00B7 ", 'Goods', " \u00B7", ' ', money(item.unit_price), " ", item.unit && ' / ' + item.unit] })] }), _jsxs("label", { children: ["Quantity", _jsx("input", { style: { width: '7rem' }, "aria-label": 'Quantity for ' + item.product_name, type: "number", required: true, min: "0.001", step: "0.001", value: item.quantity, onChange: (e) => update(items.map((line, j) => j === i ? { ...line, quantity: e.target.value } : line)) })] }), _jsx("strong", { children: money(totals?.lines[i]) }), _jsx("button", { type: "button", onClick: () => update(items.filter((_, j) => i !== j)), children: "Remove" })] }, item.product_id))), _jsx("button", { type: "button", onClick: () => show('products'), children: "+ Add products" }), _jsxs("div", { className: "flex items-center flex-wrap gap-4", children: [_jsxs("label", { children: ["Discount (%)", _jsx("input", { type: "number", value: discount, min: "0", max: policy.maxDiscount, disabled: policy.maxDiscount === '0', required: true, step: "0.01", onChange: (e) => set(e.target.value) })] }), _jsxs("p", { children: ["Discount limit ", policy.maxDiscount, "% \u00B7 Tax (pending approval) ", policy.demoTax, "% after discount"] })] }), problem && _jsx("p", { role: "alert", children: problem }), _jsx("button", { className: "primary", disabled: !customer || !items.length || !!problem, children: "Save draft and preview" })] }), _jsx(Summary, { totals: totals })] }), modal && (_jsx(Picker, { api: api, type: modal, close: () => show(null), selected: items.map((i) => i.product_id), choose: (r) => {
                    if (modal === 'customers') {
                        pick(r);
                        dirty();
                        show(null);
                    }
                    else
                        update([
                            ...items,
                            { ...r, quantity: '1', unit_price: r.selling_price },
                        ]);
                } }))] }));
}
function Preview({ row, type, can, edit, busy, submit }) {
    if (type === 'customers')
        return (_jsxs("section", { className: "card grid gap-4", children: [_jsx(Contact, { row: row }), _jsx("p", { children: row.is_active ? 'Active' : 'Inactive' }), can('customers.write') && (_jsx("button", { onClick: edit, children: "Edit customer" }))] }));
    if (type === 'products')
        return (_jsxs("section", { className: "card grid gap-3", children: [_jsx("h2", { children: row.product_name }), _jsxs("p", { children: [row.sku, " \u00B7 ", row.category_name, " \u00B7", ' ', 'Physical product'] }), _jsxs("p", { children: ["Selling price ", money(row.selling_price), " ", row.unit] }), _jsx("p", { children: row.is_active ? 'Active' : 'Inactive' })] }));
    const draft = row.invoice_status === 'draft' &&
        row.approval_status === 'not_submitted' &&
        row.discount_percent !== null;
    return (_jsxs("div", { className: "grid xl:grid-cols-[minmax(0,1fr)_310px] gap-5", children: [_jsxs("section", { className: "card grid gap-5", children: [_jsxs("h2", { children: ["Invoice ", reference(row), " \u00B7 ", label(row.invoice_status)] }), _jsxs("p", { children: ["Approval ", _jsx(Badge, { children: label(row.approval_status) })] }), row.rejection_reason && (_jsxs("p", { role: "alert", children: ["Previous rejection: ", row.rejection_reason] })), _jsx(Contact, { row: row }), _jsxs("p", { children: ["Invoice date ", row.date_text, " \u00B7 Due ", row.due_text || '—'] }), _jsx("div", { className: "overflow-auto", children: _jsxs("table", { children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { children: "Item" }), _jsx("th", { children: "Quantity" }), _jsx("th", { children: "Price" }), _jsx("th", { children: "Amount" })] }) }), _jsx("tbody", { children: row.items.map((i) => (_jsxs("tr", { children: [_jsxs("td", { children: [i.product_name, " \u00B7 ", i.sku] }), _jsx("td", { children: i.quantity }), _jsx("td", { children: money(i.unit_price) }), _jsx("td", { children: money(i.line_total) })] }, i.invoice_item_id))) })] }) }), _jsxs("p", { children: ["Discount ", row.discount_percent ?? '—', "% \u00B7 Tax (pending approval)", ' ', row.demo_tax_percent ?? '—', "%"] }), _jsxs("div", { className: "flex flex-wrap gap-3", children: [draft && can('invoices.write') && (_jsx("button", { disabled: busy, onClick: edit, children: "Edit draft" })), draft && can('invoices.submit') && (_jsx("button", { className: "primary", disabled: busy, onClick: () => {
                                    if (window.confirm('Submit this invoice for owner approval? Editing will be locked.'))
                                        submit(row);
                                }, children: "Submit for approval" }))] })] }), _jsx(Summary, { totals: {
                    ...row,
                    taxable: row.discount_percent == null
                        ? '—'
                        : calculate(row.items, row.discount_percent ?? '0', row.demo_tax_percent ?? '0')
                            .taxable,
                } })] }));
}
export default function Sales({ token, signOut }) {
    const api = useCallback(async (path, method = 'GET', body, signal) => {
        const response = await fetch(endpoint + '/' + path, {
            method,
            signal,
            headers: {
                Authorization: 'Bearer ' + token,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(body),
        });
        const json = await response.json().catch(() => null);
        if (!response.ok || !json)
            throw Error(json?.error?.message || 'Could not load sales data');
        return json.data;
    }, [token]);
    const { data: user, error } = useData(api, 'auth/me');
    const can = (p) => user?.permissions.includes(p) ?? false;
    const tabs = Object.keys(names).filter((t) => can(t + '.read') &&
        (t !== 'invoices' || (can('customers.read') && can('products.read'))));
    const [view, setView] = useState({});
    const [busy, lock] = useState(false);
    const [failure, warn] = useState('');
    const dirty = useRef(false);
    useEffect(() => {
        function protect(e) {
            if (dirty.current) {
                e.preventDefault();
                e.returnValue = '';
            }
        }
        window.addEventListener('beforeunload', protect);
        return () => window.removeEventListener('beforeunload', protect);
    }, []);
    const { mode = 'list', type = tabs[0], id, notice } = view;
    const details = useData(api, id ? type + '/' + id : null, view);
    if (!user)
        return _jsx(Wait, { error: error });
    function leave() {
        return (!busy && (!dirty.current || window.confirm('Discard unsaved changes?')));
    }
    function go(next) {
        if (leave()) {
            dirty.current = false;
            warn('');
            setView(next);
        }
    }
    async function write(path, method, body, next) {
        if (busy)
            return;
        lock(true);
        warn('');
        try {
            const row = await api(path, method, body);
            dirty.current = false;
            setView({ ...next, mode: 'view', row });
        }
        catch (e) {
            warn(message(e));
        }
        finally {
            lock(false);
        }
    }
    const row = view.row || details.data;
    const props = {
        api,
        type,
        row,
        busy,
        dirty: () => {
            dirty.current = true;
        },
        can,
        edit: () => go({ type, mode: 'edit', row }),
        submit: (r) => write('invoices/' + r.invoice_id + '/submit', 'POST', { revision: r.revision }, { type, notice: 'Submitted for owner approval.' }),
        save: (t, key, data) => write(t + (key ? '/' + key : ''), key ? 'PATCH' : 'POST', data, {
            type: t,
            notice: t === 'customers'
                ? 'Customer saved.'
                : 'Draft saved. Check the final prices before submitting.',
        }),
    };
    return (_jsxs("div", { className: "sales min-h-screen md:grid md:grid-cols-[205px_minmax(0,1fr)]", children: [_jsxs("nav", { className: "flex flex-wrap md:flex-col items-stretch gap-2 p-4 md:p-6", children: [_jsxs("h2", { className: "w-full md:mb-7", children: [_jsx("span", { className: "logo", children: "V" }), " VHIR"] }), tabs.map((t) => (_jsxs("button", { "aria-pressed": t === type, onClick: () => go({ type: t }), children: [_jsx(NavIcon, { name: t }), names[t]] }, t))), _jsx("p", { className: "mt-auto pt-4 font-semibold", children: user.fullName }), _jsx("button", { onClick: () => {
                            if (leave()) {
                                dirty.current = false;
                                signOut();
                            }
                        }, children: "Sign out" })] }), _jsxs("main", { className: "min-w-0 px-4 py-7 lg:px-9 lg:py-6", children: [_jsxs("p", { className: "trail", children: ["Workspace ", _jsx("span", { children: "/" }), " Sales & billing"] }), !tabs.includes(type) ? (_jsx("p", { children: "No sales permissions assigned." })) : (_jsxs(_Fragment, { children: [_jsxs("div", { className: "flex items-center gap-4 justify-between flex-wrap mb-6", children: [_jsx("h1", { children: mode === 'list'
                                            ? names[type]
                                            : mode === 'view'
                                                ? type === 'invoices'
                                                    ? 'Invoice preview'
                                                    : 'Details'
                                                : (row ? 'Edit ' : 'Create ') +
                                                    (type === 'customers' ? 'customer' : 'invoice draft') }), mode === 'list' ? (type !== 'products' &&
                                        can(type + '.write') && (_jsxs("button", { className: "primary", onClick: () => go({ type, mode: 'edit' }), children: ["+ ", type === 'customers' ? 'Add customer' : 'Create invoice'] }))) : (_jsxs("button", { onClick: () => go({ type }), children: ["Back to ", type] }))] }), failure && _jsx("p", { role: "alert", children: failure }), notice && _jsx("p", { role: "status", children: notice }), mode === 'list' ? (_jsx(Directory, { api: api, type: type, choose: (r) => go({ type, mode: 'view', id: type === 'customers' ? r.customer_id : type === 'products' ? r.product_id : r.invoice_id }) }, type)) : id && !row ? (_jsx(Wait, { error: details.error })) : mode === 'view' ? (_jsx(Preview, { ...props, row: row, type: type })) : type === 'customers' ? (_jsx(Customer, { ...props })) : (_jsx(Editor, { ...props }))] }))] })] }));
}
