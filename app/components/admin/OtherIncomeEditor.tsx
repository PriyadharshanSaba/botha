"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { monthLabel, type MonthFinance } from "@/app/lib/admin/finance-months";

/** Inline form for a month's income that has no invoice. */
export default function OtherIncomeEditor({ m, onDone }: { m: MonthFinance; onDone: () => void }) {
  const router = useRouter();
  const [amount, setAmount] = useState(m.otherIncomePaise > 0 ? String(m.otherIncomePaise / 100) : "");
  const [note, setNote] = useState(m.otherIncomeNote ?? "");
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
    const r = await fetch("/api/admin/other-income", {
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
        placeholder="Other income ₹"
        aria-label={`Other income for ${monthLabel(m.month)} in rupees`}
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        autoFocus
      />
      <input
        className="admin-input"
        type="text"
        maxLength={200}
        placeholder="Note (optional)"
        aria-label={`Other income note for ${monthLabel(m.month)}`}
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
