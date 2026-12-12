"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { monthLabel, type MonthFinance } from "@/app/lib/admin/finance-months";
import ZohoSyncButton from "./ZohoSyncButton";

function rupees(paise: number) {
  const sign = paise < 0 ? "−" : "";
  return sign + "₹" + (Math.abs(paise) / 100).toLocaleString("en-IN", { maximumFractionDigits: 0 });
}

type EditorKind = "expense" | "otherIncome";

const EDITORS: Record<EditorKind, { endpoint: string; label: string }> = {
  expense: { endpoint: "/api/admin/expenses", label: "Expenses" },
  otherIncome: { endpoint: "/api/admin/other-income", label: "Other income" },
};

function AmountEditor({ m, kind, onDone }: { m: MonthFinance; kind: EditorKind; onDone: () => void }) {
  const { endpoint, label } = EDITORS[kind];
  const recorded = kind === "expense" ? m.expenseRecorded : m.otherIncomePaise > 0;
  const currentPaise = kind === "expense" ? m.expensePaise : m.otherIncomePaise;
  const currentNote = kind === "expense" ? m.expenseNote : m.otherIncomeNote;
  const router = useRouter();
  const [amount, setAmount] = useState(recorded ? String(currentPaise / 100) : "");
  const [note, setNote] = useState(currentNote ?? "");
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
    const r = await fetch(endpoint, {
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
        placeholder={`${label} ₹`}
        aria-label={`${label} for ${monthLabel(m.month)} in rupees`}
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        autoFocus
      />
      <input
        className="admin-input"
        type="text"
        maxLength={200}
        placeholder="Note (optional)"
        aria-label={`${label} note for ${monthLabel(m.month)}`}
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      {error && <p className="admin-msg-err" role="alert">{error}</p>}
      <div className="admin-fin-editor-actions">
        <button type="submit" className="admin-btn admin-btn-sm" disabled={busy}>
          {busy ? "Saving…" : "Save"}
        </button>
        <button type="button" className="admin-btn admin-btn-outline admin-btn-sm" onClick={onDone} disabled={busy}>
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
  const [editing, setEditing] = useState<{ month: string; kind: EditorKind } | null>(null);

  // Net is only meaningful for months whose expenses are known — a month
  // without expenses must not count as pure profit.
  const recorded = months.filter((m) => m.expenseRecorded);
  const income = months.reduce((s, m) => s + m.incomePaise, 0);
  const expense = recorded.reduce((s, m) => s + m.expensePaise, 0);
  const net = recorded.reduce((s, m) => s + m.netPaise, 0);
  const missing = months.length - recorded.length;

  return (
    <section className="admin-fin" aria-labelledby="admin-fin-title">
      <div className="admin-fin-head">
        <div>
          <h2 id="admin-fin-title" className="admin-h2">Income vs expenses</h2>
          <p className="admin-fin-sub">
            Since {monthLabel(months[0].month)} · income excludes GST · expenses from Zoho Books or entered manually
          </p>
        </div>
        <ZohoSyncButton connected={zohoConnected} />
      </div>

      <div className="admin-fin-total">
        <dl className="admin-fin-summary">
          <div>
            <dt>Income</dt>
            <dd>{rupees(income)}</dd>
          </div>
          <div>
            <dt>Expenses</dt>
            <dd>{recorded.length ? rupees(expense) : "—"}</dd>
          </div>
          <div className={recorded.length ? (net >= 0 ? "is-up" : "is-down") : undefined}>
            <dt>Net</dt>
            <dd>{recorded.length ? signedRupees(net) : "—"}</dd>
          </div>
        </dl>
        {missing > 0 && (
          <p className="admin-fin-summary-hint">
            {recorded.length === 0
              ? "Add expenses to see net"
              : `Expenses & net cover only ${recorded.map((m) => monthLabel(m.month).split(" ")[0]).join(", ")}`}
          </p>
        )}
      </div>

      <div className="admin-fin-grid">
        {months.map((m) => {
          const status = !m.expenseRecorded ? "pending" : m.netPaise >= 0 ? "up" : "down";
          const label = monthLabel(m.month);
          return (
            <article key={m.month} className={`admin-fin-card is-${status}`} aria-label={label}>
              <header className="admin-fin-month">
                <span>{label}</span>
                {m.expenseSource && (
                  <span className="admin-pill">{m.expenseSource === "zoho" ? "Zoho" : "Manual"}</span>
                )}
              </header>

              {editing?.month === m.month ? (
                <AmountEditor m={m} kind={editing.kind} onDone={() => setEditing(null)} />
              ) : (
                <>
                  <dl className="admin-fin-rows">
                    <div>
                      <dt>Income</dt>
                      <dd>
                        <button
                          type="button"
                          className="admin-fin-value-btn"
                          onClick={() => setEditing({ month: m.month, kind: "otherIncome" })}
                          title="Click to add or edit income without an invoice"
                          aria-label={`Edit other income for ${label}`}
                        >
                          {rupees(m.incomePaise)}
                        </button>
                      </dd>
                    </div>
                    {m.otherIncomePaise > 0 && (
                      <div title={m.otherIncomeNote ?? undefined}>
                        <dt>incl. other income</dt>
                        <dd>{rupees(m.otherIncomePaise)}</dd>
                      </div>
                    )}
                    {m.unpaidPaise > 0 && (
                      <div className="admin-fin-unpaid">
                        <dt>Unpaid</dt>
                        <dd>{rupees(m.unpaidPaise)}</dd>
                      </div>
                    )}
                    <div>
                      <dt>Expenses</dt>
                      <dd>
                        {m.expenseRecorded ? (
                          <button
                            type="button"
                            className="admin-fin-value-btn"
                            onClick={() => setEditing({ month: m.month, kind: "expense" })}
                            title={m.expenseNote ? `${m.expenseNote} · click to edit` : "Click to edit"}
                            aria-label={`Edit expenses for ${label}`}
                          >
                            {rupees(m.expensePaise)}
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="admin-btn admin-btn-outline admin-btn-sm"
                            onClick={() => setEditing({ month: m.month, kind: "expense" })}
                            aria-label={`Add expenses for ${label}`}
                          >
                            + Add
                          </button>
                        )}
                      </dd>
                    </div>
                  </dl>

                  <div className="admin-fin-net">
                    {m.expenseRecorded ? (
                      <>
                        <BreakEvenBar incomePaise={m.incomePaise} expensePaise={m.expensePaise} />
                        <div className="admin-fin-net-row">
                          <span className={`admin-pill ${status === "up" ? "admin-pill-ok" : "admin-pill-err"}`}>
                            {status === "up" ? "Profit" : "Loss"}
                          </span>
                          <span className="admin-fin-net-value">{signedRupees(m.netPaise)}</span>
                        </div>
                      </>
                    ) : (
                      <span className="admin-fin-net-pending">Add expenses to see net</span>
                    )}
                  </div>
                </>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}

function signedRupees(paise: number) {
  return paise > 0 ? "+" + rupees(paise) : rupees(paise);
}

/** Expenses as a share of income: full bar = break-even, red overflow = loss. */
function BreakEvenBar({ incomePaise, expensePaise }: { incomePaise: number; expensePaise: number }) {
  const ratio = incomePaise > 0 ? expensePaise / incomePaise : expensePaise > 0 ? Infinity : 0;
  const pct = Math.min(100, Math.round(ratio * 100));
  const over = ratio > 1;
  const text = Number.isFinite(ratio) ? `${Math.round(ratio * 100)}% of income spent` : "No income this month";
  return (
    <div className="admin-fin-bar" title={text}>
      <div
        className={`admin-fin-bar-fill${over ? " is-over" : ""}`}
        style={{ width: `${pct}%` }}
        role="meter"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-label={text}
      />
    </div>
  );
}
