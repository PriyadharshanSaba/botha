"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import ManualInvoiceLineItems, {
  emptyLineItem,
  formatRupees,
  lineTaxablePaise,
  type LineItemDraft,
} from "./ManualInvoiceLineItems";

type BuyerDraft = {
  name: string;
  email: string;
  gstin: string;
  pan: string;
  line1: string;
  line2: string;
  city: string;
  state: string;
  pincode: string;
};

type IssuedInvoice = {
  invoiceId: string;
  invoiceNumber: string;
  totalPaise: number;
  pdfObjectKey: string | null;
};

const EMPTY_BUYER: BuyerDraft = {
  name: "",
  email: "",
  gstin: "",
  pan: "",
  line1: "",
  line2: "",
  city: "",
  state: "",
  pincode: "",
};

const BUYER_FIELDS: {
  key: keyof BuyerDraft;
  label: string;
  required?: boolean;
  type?: string;
  mono?: boolean;
  /** Shares a row of three on desktop instead of two. */
  third?: boolean;
}[] = [
  { key: "name", label: "Buyer name", required: true },
  { key: "email", label: "Email", type: "email" },
  { key: "gstin", label: "GSTIN", mono: true },
  { key: "pan", label: "PAN", mono: true },
  { key: "line1", label: "Address line 1" },
  { key: "line2", label: "Address line 2" },
  { key: "city", label: "City", third: true },
  { key: "state", label: "State", third: true },
  { key: "pincode", label: "PIN code", mono: true, third: true },
];

export default function ManualInvoiceForm() {
  const router = useRouter();
  const nextKey = useRef(1);
  const [buyer, setBuyer] = useState<BuyerDraft>(EMPTY_BUYER);
  const [narration, setNarration] = useState("");
  const [paymentSchedule, setPaymentSchedule] = useState("");
  const [items, setItems] = useState<LineItemDraft[]>(() => [emptyLineItem(0)]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [issued, setIssued] = useState<IssuedInvoice | null>(null);

  const subtotalPaise = items.reduce((sum, item) => sum + lineTaxablePaise(item), 0);

  function updateItem(key: number, patch: Partial<Omit<LineItemDraft, "key">>) {
    setItems((prev) => prev.map((it) => (it.key === key ? { ...it, ...patch } : it)));
  }

  function addItem() {
    const key = nextKey.current++;
    setItems((prev) => [...prev, emptyLineItem(key)]);
  }

  function removeItem(key: number) {
    setItems((prev) => (prev.length > 1 ? prev.filter((it) => it.key !== key) : prev));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const confirmed = window.confirm(
      `Issue a CFO & services invoice (BV/CFO/…) to "${buyer.name.trim()}" for ${formatRupees(subtotalPaise)} + GST?\n\n` +
        "This consumes the next invoice number and cannot be undone."
    );
    if (!confirmed) return;

    setBusy(true);
    setErr(null);
    setIssued(null);
    try {
      const r = await fetch("/api/admin/invoices", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          buyer: {
            name: buyer.name,
            email: buyer.email,
            gstin: buyer.gstin,
            pan: buyer.pan,
            address: {
              line1: buyer.line1,
              line2: buyer.line2,
              city: buyer.city,
              state: buyer.state,
              pincode: buyer.pincode,
            },
          },
          lineItems: items.map(({ description, hsnSac, qty, unit, unitPriceRs }) => ({
            description,
            hsnSac,
            qty,
            unit,
            unitPriceRs,
          })),
          narration,
          paymentSchedule,
        }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        setErr(j.error || `Request failed (${r.status})`);
        return;
      }
      setIssued(j as IssuedInvoice);
      setBuyer(EMPTY_BUYER);
      setNarration("");
      setPaymentSchedule("");
      setItems([emptyLineItem(nextKey.current++)]);
      router.refresh();
    } catch {
      setErr("Network error — check the invoices list before retrying to avoid a duplicate.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <h2 className="admin-h2">Issue manual invoice</h2>
      <div className="admin-card admin-invoice-card">
        <form onSubmit={submit} className="admin-form admin-invoice-form" aria-busy={busy}>
          <fieldset className="admin-invoice-fieldset" disabled={busy} aria-describedby="inv-buyer-hint">
            <legend className="admin-invoice-legend">Buyer</legend>
            <span className="admin-field-hint admin-invoice-hint" id="inv-buyer-hint">
              GSTIN or full address required (sets place of supply). Indian buyers only.
            </span>
            <div className="admin-invoice-grid">
              {BUYER_FIELDS.map((f) => (
                <div className={`admin-field${f.third ? " admin-invoice-third" : ""}`} key={f.key}>
                  <label htmlFor={`inv-buyer-${f.key}`}>
                    {f.label}
                    {f.required ? " *" : ""}
                  </label>
                  <input
                    id={`inv-buyer-${f.key}`}
                    className={`admin-input${f.mono ? " mono" : ""}`}
                    type={f.type ?? "text"}
                    required={f.required}
                    maxLength={200}
                    value={buyer[f.key]}
                    onChange={(e) => setBuyer((b) => ({ ...b, [f.key]: e.target.value }))}
                  />
                </div>
              ))}
            </div>
          </fieldset>

          <fieldset className="admin-invoice-fieldset" disabled={busy}>
            <legend className="admin-invoice-legend">Invoice</legend>
            <div className="admin-invoice-grid">
              <div className="admin-field">
                <label htmlFor="inv-payment-schedule">Payment schedule</label>
                <textarea
                  id="inv-payment-schedule"
                  className="admin-textarea"
                  rows={2}
                  maxLength={500}
                  placeholder="e.g. Rs. 7,000 due 15 Nov 2026"
                  aria-describedby="inv-payment-schedule-hint"
                  value={paymentSchedule}
                  onChange={(e) => setPaymentSchedule(e.target.value)}
                />
                <p id="inv-payment-schedule-hint" className="admin-field-hint">
                  Printed under Payment Details, below the bank account.
                </p>
              </div>
              <div className="admin-field">
                <label htmlFor="inv-narration">Narration</label>
                <textarea
                  id="inv-narration"
                  className="admin-textarea"
                  rows={2}
                  maxLength={2000}
                  value={narration}
                  onChange={(e) => setNarration(e.target.value)}
                />
              </div>
            </div>
          </fieldset>

          <ManualInvoiceLineItems
            items={items}
            disabled={busy}
            onChange={updateItem}
            onAdd={addItem}
            onRemove={removeItem}
          />

          <div className="admin-invoice-foot">
            <p className="admin-invoice-subtotal" aria-live="polite">
              Subtotal (ex-GST) <strong>{formatRupees(subtotalPaise)}</strong>
              <span className="admin-field-hint">GST is computed server-side when the invoice is issued.</span>
            </p>
            <button type="submit" className="admin-btn" disabled={busy}>
              {busy ? "Issuing…" : "Issue invoice"}
            </button>
          </div>
        </form>
        <div aria-live="polite">
          {issued && (
            <p className="admin-msg-ok">
              Issued <strong className="mono">{issued.invoiceNumber}</strong> for{" "}
              {formatRupees(issued.totalPaise)} (incl. GST).{" "}
              {issued.pdfObjectKey ? (
                <a
                  href={`/api/admin/invoices/${issued.invoiceId}/pdf`}
                  target="_blank"
                  rel="noreferrer"
                  className="admin-table-link"
                >
                  Download PDF
                </a>
              ) : (
                `PDF generation failed — regenerate the PDF for invoice id ${issued.invoiceId}.`
              )}
            </p>
          )}
          {err && <p className="admin-msg-err">{err}</p>}
        </div>
      </div>
    </section>
  );
}
