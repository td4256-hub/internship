import { useEffect, useMemo, useState } from "react";
import "./finance.css";

const API = "/api/v1/finance";
const money = (value) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number(value || 0));

const getJson = async (path, token) => {
  const response = await fetch(`${API}${path}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    throw new Error(`Request failed (${response.status}) for ${path}`);
  }

  return response.json();
};

function NavIcon({ type }) {
  const icons = {
    overview: "▦",
    payments: "↔",
    invoices: "▤",
    reports: "▥",
    notifications: "♧",
  };
  return <span className="finance-nav-icon" aria-hidden="true">{icons[type] || "•"}</span>;
}

function StatCard({ title, value, note, tone = "green" }) {
  return (
    <article className="finance-stat-card">
      <p className="finance-stat-label">{title}</p>
      <strong className="finance-stat-value">{value}</strong>
      <p className={`finance-stat-note ${tone}`}>{note}</p>
    </article>
  );
}

function TrendChart({ data }) {
  const months = data?.length ? data : [
    { month: "Jul", total: 28 }, { month: "Aug", total: 39 },
    { month: "Sep", total: 34 }, { month: "Oct", total: 55 },
    { month: "Nov", total: 46 }, { month: "Dec", total: 63 },
  ];
  const max = Math.max(...months.map((item) => Number(item.total || item.amount || 0)), 1);

  return (
    <div className="finance-chart" role="img" aria-label="Payment collection trend over six months">
      <div className="finance-chart-grid">
        {months.slice(-6).map((item, index) => {
          const height = Math.max(8, (Number(item.total || item.amount || 0) / max) * 100);
          return (
            <div className="finance-chart-column" key={`${item.month || item.label}-${index}`}>
              <div className={`finance-chart-bar ${index === months.slice(-6).length - 1 ? "current" : ""}`}
                style={{ height: `${height}%` }} />
              <span>{item.month || item.label || "—"}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function StatusPill({ status }) {
  const value = String(status || "Pending").toLowerCase();
  const label = value.includes("confirm") || value.includes("received") || value === "paid"
    ? "Received" : value.includes("draft") ? "Draft" : value.includes("fail")
      ? "Failed" : "Pending";
  return <span className={`finance-status ${label.toLowerCase()}`}>{label}</span>;
}

export default function Finance({ token }) {
  const [active, setActive] = useState("Overview");
  const [dashboard, setDashboard] = useState(null);
  const [payments, setPayments] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [reports, setReports] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const [dash, pay, inv, rep, note] = await Promise.all([
         getJson("/dashboard", token),
         getJson("/payments", token),
         getJson("/invoices/outstanding", token),
         getJson("/reports", token),
         getJson("/notifications", token),
        ]);
        if (!mounted) return;
        setDashboard(dash?.data ?? dash);
        setPayments(pay?.data ?? pay?.payments ?? pay ?? []);
        setInvoices(inv?.data ?? inv?.invoices ?? inv ?? []);
        setReports(rep?.data ?? rep);
        setNotifications(note?.data ?? note?.notifications ?? note ?? []);
      } catch (e) {
        if (mounted) setError(e.message || "Unable to load finance data.");
      } finally {
        if (mounted) setLoading(false);
      }
    };
    load();
    return () => { mounted = false; };
  }, [token]);

  const filteredPayments = useMemo(() => {
    const q = search.toLowerCase();
    return (Array.isArray(payments) ? payments : []).filter((p) =>
      [p.payment_id, p.reference, p.invoice_number, p.invoice_id, p.customer_name]
        .some((value) => String(value || "").toLowerCase().includes(q))
    );
  }, [payments, search]);

  const recent = (Array.isArray(payments) ? payments : []).slice(0, 5);
  const amountReceived = dashboard?.payments_received ?? dashboard?.total_received ?? reports?.payments_received ?? 0;
  const outstanding = dashboard?.outstanding ?? dashboard?.outstanding_balance ?? reports?.outstanding ?? 0;
  const paidCount = dashboard?.paid_invoices ?? dashboard?.fully_paid_count ?? 0;
  const partialCount = dashboard?.partial_unpaid ?? dashboard?.unpaid_or_partial_count ?? 0;
  const trend = dashboard?.collection_trend ?? reports?.collection_trend ?? [];

  const navItems = ["Overview", "Payment records", "Outstanding invoices", "Finance reports", "Notifications"];

  return (
    <div className="vhir-finance">
      <aside className="finance-sidebar">
        <div className="finance-brand"><span className="finance-brand-mark">V</span><span>VHIR<span className="brand-dot">.</span></span></div>
        <p className="finance-side-caption">FINANCE</p>
        <nav className="finance-nav">
          {navItems.map((item, i) => {
            const type = ["overview", "payments", "invoices", "reports", "notifications"][i];
            return (
              <button key={item} className={`finance-nav-item ${active === item ? "active" : ""}`}
                onClick={() => setActive(item)}>
                <NavIcon type={type} />{item}
              </button>
            );
          })}
        </nav>
        <div className="finance-sidebar-bottom">
          <span className="finance-user-avatar">F</span>
          <div><strong>Finance</strong><small>VHIR workspace</small></div>
        </div>
      </aside>

      <main className="finance-main">
        <header className="finance-topbar">
          <div className="finance-breadcrumb">Workspace <span>/</span> Finance overview</div>
          <div className="finance-top-actions"><button onClick={() => setActive("Notifications")}>Notifications</button>
            <span className="finance-account-avatar">V</span><strong>Account</strong></div>
        </header>

        <section className="finance-page-heading">
          <div><h1>{active === "Overview" ? "Finance overview" : active}</h1>
            <p>{active === "Overview" ? "Monitor receipts and outstanding balances." : `Review ${active.toLowerCase()} across your business.`}</p>
          </div>
          <button className="finance-primary-btn" onClick={() => setActive("Payment records")}>View payment records <span>→</span></button>
        </section>

        {error && <div className="finance-alert">{error} <span>Check that the finance API is running.</span></div>}
        {loading && <div className="finance-loading">Loading finance records…</div>}

        {active === "Overview" && <>
          <section className="finance-stats">
            <StatCard title="Payments received" value={money(amountReceived)} note="This month" />
            <StatCard title="Outstanding" value={money(outstanding)} note="Customer invoices" />
            <StatCard title="Paid invoices" value={paidCount} note="Fully settled" />
            <StatCard title="Partial / unpaid" value={partialCount} note="Need follow-up" tone="orange" />
          </section>

          <section className="finance-overview-grid">
            <article className="finance-panel finance-trend-panel">
              <div className="finance-panel-heading"><div><h2>Payment collection trend</h2><p>Last 6 months</p></div><span>Jul — Dec 2026</span></div>
              <TrendChart data={trend} />
            </article>
            <article className="finance-panel finance-attention-panel">
              <div className="finance-panel-heading"><div><h2>Needs attention</h2><p>Priority operational follow-up</p></div></div>
              <div className="finance-attention-row"><b className="attention-amount">₹18K</b><span>Amount due this week</span></div>
              <div className="finance-attention-row"><b className="attention-count">6</b><span>Overdue invoices</span></div>
              <div className="finance-attention-row"><b className="attention-count">2</b><span>Supplier references to review</span></div>
              <button className="finance-text-link" onClick={() => setActive("Outstanding invoices")}>View relevant records <span>→</span></button>
            </article>
          </section>

          <section className="finance-panel finance-activity-panel">
            <div className="finance-table-heading"><h2>Recent activity</h2><button onClick={() => setActive("Payment records")}>View all records <span>→</span></button></div>
            <PaymentTable rows={recent} />
          </section>
        </>}

        {active === "Payment records" && <section className="finance-panel finance-full-table">
          <div className="finance-table-heading"><h2>Payment records</h2><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search payment or invoice…" /></div>
          <PaymentTable rows={filteredPayments} />
        </section>}

        {active === "Outstanding invoices" && <section className="finance-panel finance-full-table">
          <div className="finance-table-heading"><h2>Outstanding invoices</h2><span>{Array.isArray(invoices) ? invoices.length : 0} records</span></div>
          <div className="finance-table-scroll"><table><thead><tr><th>Invoice</th><th>Customer</th><th>Invoice total</th><th>Paid</th><th>Balance due</th><th>Status</th></tr></thead>
            <tbody>{(Array.isArray(invoices) ? invoices : []).map((row, i) => <tr key={row.invoice_id || i}>
              <td className="finance-reference">{row.invoice_number || row.invoice_id || "—"}</td><td>{row.customer_name || "—"}</td>
              <td>{money(row.total_amount || row.invoice_total)}</td><td>{money(row.paid_amount || row.amount_paid)}</td>
              <td>{money(row.outstanding_amount || row.balance_due || row.outstanding)}</td><td><StatusPill status={row.payment_status || row.status}/></td>
            </tr>)}</tbody></table></div>
        </section>}

        {active === "Finance reports" && <section className="finance-stats">
          <StatCard title="Payments received" value={money(amountReceived)} note="Collected" />
          <StatCard title="Outstanding balance" value={money(outstanding)} note="Awaiting payment" />
          <StatCard title="Paid invoices" value={paidCount} note="Fully settled" />
          <StatCard title="Partial / unpaid" value={partialCount} note="Follow-up required" tone="orange" />
        </section>}

        {active === "Notifications" && <section className="finance-panel finance-full-table">
          <div className="finance-table-heading"><h2>Notifications</h2></div>
          {Array.isArray(notifications) && notifications.length ? notifications.map((n, i) =>
            <div className="finance-notification" key={n.id || i}><strong>{n.title || n.message || "Finance notification"}</strong><small>{n.created_at || n.date || ""}</small></div>
          ) : <p className="finance-empty">No finance notifications to show.</p>}
        </section>}
      </main>
    </div>
  );
}

function PaymentTable({ rows }) {
  const list = Array.isArray(rows) ? rows : [];
  return <div className="finance-table-scroll"><table>
    <thead><tr><th>Reference</th><th>Description</th><th>Date</th><th>Value / quantity</th><th>Status</th></tr></thead>
    <tbody>{list.length ? list.map((row, i) => <tr key={row.payment_id || row.id || i}>
      <td className="finance-reference">{row.reference || row.payment_id || `PAY-${String(i + 1).padStart(3, "0")}`}</td>
      <td>{row.invoice_number || row.invoice_id || row.description || "Customer payment"}</td>
      <td>{row.payment_date ? new Date(row.payment_date).toLocaleDateString("en-IN", { day: "2-digit", month: "short" }) : "—"}</td>
      <td>{money(row.amount)}</td><td><StatusPill status={row.status || row.payment_status}/></td>
    </tr>) : <tr><td colSpan="5" className="finance-empty">No payment records found.</td></tr>}</tbody>
  </table></div>;
}
