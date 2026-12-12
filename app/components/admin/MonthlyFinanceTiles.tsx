"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { monthLabel, type MonthFinance } from "@/app/lib/admin/finance-months";
import ZohoSyncButton from "./ZohoSyncButton";

function rupees(paise: number) {
  const sign = paise < 0 ? "−" : "";
  return sign + "₹" + (Math.abs(paise) / 100).toLocaleString("en-IN", { maximumFractionDigits: 0 });
}

function ExpenseEditor({ m, onDone }: { m: MonthFinance; onDone: () => void }) {
  const router = useRouter();
  const [amount, setAmount] = useState(m.expenseRecorded ? String(m.expensePaise / 100) : "");
  const [note, setNote] = useState(m.expenseNote ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const amountRs = Number(amount);
    if (amount.trim() === "" || !Number.isFinite(amountRs) || amountRs < 0) {
      setError("Enter an amount ≥ 0");
      return;
    }
    setBusy(true);
    setError(null);
    const r = await fetch("/api/admin/expenses", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ month: m.month, amountRs, note }),
    }).catch(() => null);
    setBusy(false);
    if (!r || !r.ok) {
      const data = r ? ((await r.json().catch(() => ({}))) as { error?: string }) : {};
      setError(data.error ?? "Could not save");
      return;
    }
    onDone();
    router.refresh();
  }

  return (
    <form className="admin-fin-editor" onSubmit={save}>
      <input
        className="admin-input"
        type="number"
        min={0}
        step="0.01"
        inputMode="decimal"
        placeholder="Expenses ₹"
        aria-label={`Expenses for ${monthLabel(m.month)} in rupees`}
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        autoFocus
      />
      <input
        className="admin-input"
        type="text"
        maxLength={200}
        placeholder="Note (optional)"
        aria-label={`Expense note for ${monthLabel(m.month)}`}
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      {error && <p className="admin-fin-error" role="alert">{error}</p>}
      <div className="admin-fin-editor-actions">
        <button type="submit" className="admin-btn" disabled={busy}>
          {busy ? "Saving…" : "Save"}
        </button>
        <button type="button" className="admin-btn admin-btn-outline" onClick={onDone} disabled={busy}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export default function MonthlyFinanceTiles({
  months,
  zohoConnected,
}: {
  months: MonthFinance[];
  zohoConnected: boolean;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const totals = months.reduce(
    (t, m) => ({ income: t.income + m.incomePaise, expense: t.expense + m.expensePaise }),
    { income: 0, expense: 0 }
  );
  const totalNet = totals.income - totals.expense;

  return (
    <section className="admin-fin" aria-labelledby="admin-fin-title">
      <div className="admin-fin-head">
        <div>
          <h2 id="admin-fin-title" className="admin-h2">Income vs expenses</h2>
          <p className="admin-fin-sub">
            Last {months.length} months · income = invoiced value excl. GST · expenses from Zoho Books or entered manually
          </p>
          <ZohoSyncButton connected={zohoConnected} />
        </div>
        <div className={`admin-fin-total ${totalNet >= 0 ? "is-up" : "is-down"}`}>
          <span className="admin-fin-total-label">{months.length}-month net</span>
          <span className="admin-fin-total-value">{rupees(totalNet)}</span>
        </div>
      </div>

      <div className="admin-fin-grid">
        {months.map((m) => {
          const status = !m.expenseRecorded ? "pending" : m.netPaise >= 0 ? "up" : "down";
          return (
            <article key={m.month} className={`admin-fin-card is-${status}`}>
              <header className="admin-fin-month">
                {monthLabel(m.month)}
                {m.expenseSource && (
                  <span className={`admin-fin-source is-${m.expenseSource}`}>
                    {m.expenseSource === "zoho" ? "Zoho" : "Manual"}
                  </span>
                )}
              </header>
              <dl className="admin-fin-rows">
                <div>
                  <dt>Income</dt>
                  <dd>{rupees(m.incomePaise)}</dd>
                </div>
                {m.unpaidPaise > 0 && (
                  <div className="admin-fin-unpaid">
                    <dt>of which unpaid</dt>
                    <dd>{rupees(m.unpaidPaise)}</dd>
                  </div>
                )}
                <div>
                  <dt>Expenses</dt>
                  <dd>{m.expenseRecorded ? rupees(m.expensePaise) : <span className="admin-fin-missing">not set</span>}</dd>
                </div>
              </dl>
              {editing === m.month ? (
                <ExpenseEditor m={m} onDone={() => setEditing(null)} />
              ) : (
                <>
                  <div className="admin-fin-net">
                    <span className="admin-fin-badge">
                      {status === "pending" ? "Add expenses" : status === "up" ? "Profit" : "Loss"}
                    </span>
                    <span className="admin-fin-net-value">{rupees(m.netPaise)}</span>
                  </div>
                  <button
                    type="button"
                    className="admin-fin-edit"
                    onClick={() => setEditing(m.month)}
                    title={m.expenseNote ?? undefined}
                  >
                    {m.expenseRecorded ? "Edit expenses" : "Set expenses"}
                  </button>
                </>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
