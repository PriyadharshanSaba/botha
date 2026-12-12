"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { monthLabel, type ExpenseItem, type MonthFinanceDetail } from "@/app/lib/admin/finance-months";
import { dateRangeForMonths } from "@/app/lib/zoho/expense-totals";
import { CloseIcon } from "../LineIcons";
import { rupeesExact } from "./finance-format";

function dayLabel(date: string) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
}

async function errorFrom(r: Response | null, fallback: string) {
  const data = r ? ((await r.json().catch(() => ({}))) as { error?: string }) : {};
  return data.error ?? fallback;
}

/** Popup listing what makes up a month's expenses, with add and remove. */
export default function ExpensesDialog({ m, onClose }: { m: MonthFinanceDetail; onClose: () => void }) {
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const [adding, setAdding] = useState(m.expenseItems.length === 0);
  const [saving, setSaving] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const busy = saving || refreshing;
  const label = monthLabel(m.month);
  const { start, end } = dateRangeForMonths([m.month]);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  async function send(url: string, init: RequestInit, fallback: string): Promise<boolean> {
    setSaving(true);
    setError(null);
    const r = await fetch(url, init).catch(() => null);
    setSaving(false);
    if (!r || !r.ok) {
      setError(await errorFrom(r, fallback));
      return false;
    }
    startRefresh(() => router.refresh());
    return true;
  }

  async function add(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const added = await send(
      "/api/admin/expenses",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date: form.get("date"),
          description: form.get("description"),
          amountRs: Number(form.get("amount")),
        }),
      },
      "Could not add the expense"
    );
    if (added) setAdding(false);
  }

  async function remove(item: ExpenseItem) {
    if (!window.confirm(`Remove "${item.description}" (${rupeesExact(item.amountPaise)})?`)) return;
    await send(`/api/admin/expenses/${item.id}`, { method: "DELETE" }, "Could not remove the expense");
  }

  return (
    <dialog
      ref={ref}
      className="admin-exp"
      aria-labelledby="admin-exp-title"
      onClose={onClose}
      onClick={(e) => {
        // The dialog's own box is fully covered by its content, so a click that lands on it is on the backdrop.
        if (e.target === ref.current) ref.current?.close();
      }}
    >
      <div className="admin-exp-body" aria-busy={busy}>
        <header className="admin-exp-head">
          <h3 id="admin-exp-title">{label} expenses</h3>
          <button type="button" className="admin-exp-icon" aria-label="Close" onClick={() => ref.current?.close()}>
            <CloseIcon />
          </button>
        </header>

        {m.expenseItems.length === 0 ? (
          <p className="admin-exp-empty">No expenses recorded for this month yet.</p>
        ) : (
          <>
            <ul className="admin-exp-list">
              {m.expenseItems.map((item) => (
                <li key={item.id}>
                  <div className="admin-exp-what">
                    <span>{item.description}</span>
                    <small>
                      {dayLabel(item.date)}
                      {item.source === "zoho" && " · Zoho"}
                    </small>
                  </div>
                  <span className="admin-exp-amount">{rupeesExact(item.amountPaise)}</span>
                  <button
                    type="button"
                    className="admin-exp-icon"
                    aria-label={`Remove ${item.description}`}
                    disabled={busy}
                    onClick={() => remove(item)}
                  >
                    <CloseIcon />
                  </button>
                </li>
              ))}
            </ul>
            <p className="admin-exp-total">
              <span>Total</span>
              <span>{rupeesExact(m.expensePaise)}</span>
            </p>
          </>
        )}

        {error && <p className="admin-msg-err" role="alert">{error}</p>}

        {adding ? (
          <form className="admin-exp-form" onSubmit={add}>
            <label className="admin-field admin-exp-wide">
              <span className="admin-field-label">What was it for?</span>
              <input className="admin-input" name="description" required maxLength={200} />
            </label>
            <label className="admin-field">
              <span className="admin-field-label">Date</span>
              <input className="admin-input" type="date" name="date" required min={start} max={end} defaultValue={start} />
            </label>
            <label className="admin-field">
              <span className="admin-field-label">Amount (₹)</span>
              <input className="admin-input" type="number" name="amount" required min={0.01} step={0.01} inputMode="decimal" />
            </label>
            <div className="admin-exp-actions admin-exp-wide">
              <button type="submit" className="admin-btn admin-btn-sm" disabled={busy}>
                {busy ? "Saving…" : "Save"}
              </button>
              <button type="button" className="admin-btn admin-btn-sm admin-btn-outline" disabled={busy} onClick={() => setAdding(false)}>
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <button type="button" className="admin-btn admin-btn-sm admin-btn-outline" disabled={busy} onClick={() => setAdding(true)}>
            + Add expense
          </button>
        )}
      </div>
    </dialog>
  );
}
