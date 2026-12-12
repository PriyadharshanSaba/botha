"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

/** Checkbox in the invoices table: ticked = paid, unticked = issued (unpaid). */
export default function InvoicePaidToggle({
  invoiceId,
  invoiceLabel,
  paid,
}: {
  invoiceId: string;
  invoiceLabel: string;
  paid: boolean;
}) {
  const router = useRouter();
  const [checked, setChecked] = useState(paid);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle(next: boolean) {
    setBusy(true);
    setError(null);
    setChecked(next);
    const r = await fetch(`/api/admin/invoices/${encodeURIComponent(invoiceId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paid: next }),
    }).catch(() => null);
    setBusy(false);
    if (!r || !r.ok) {
      setChecked(!next);
      const data = r ? ((await r.json().catch(() => ({}))) as { error?: string }) : {};
      setError(data.error ?? "Could not update");
      return;
    }
    router.refresh();
  }

  return (
    <div className="admin-paid">
      <label className={`admin-paid-toggle ${checked ? "is-paid" : "is-unpaid"}`} title={error ?? undefined}>
        <input
          type="checkbox"
          checked={checked}
          disabled={busy}
          onChange={(e) => toggle(e.target.checked)}
          aria-label={`Mark ${invoiceLabel} as ${checked ? "unpaid" : "paid"}`}
        />
        <span>{checked ? "Paid" : "Unpaid"}</span>
      </label>
      {error && <span className="admin-paid-error" role="alert">{error}</span>}
    </div>
  );
}
