"use client";

export type LineItemDraft = {
  key: number;
  description: string;
  hsnSac: string;
  qty: string;
  unit: string;
  unitPriceRs: string;
};

export function emptyLineItem(key: number): LineItemDraft {
  return { key, description: "", hsnSac: "", qty: "1", unit: "Nos", unitPriceRs: "" };
}

/** qty × rate in paise; 0 while either field is blank or non-numeric. */
export function lineTaxablePaise(item: LineItemDraft): number {
  const qty = Number(item.qty);
  const rate = Number(item.unitPriceRs);
  if (item.qty.trim() === "" || item.unitPriceRs.trim() === "") return 0;
  if (!Number.isFinite(qty) || !Number.isFinite(rate)) return 0;
  return Math.round(qty * rate * 100);
}

export function formatRupees(paise: number): string {
  return (paise / 100).toLocaleString("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

type Props = {
  items: LineItemDraft[];
  disabled: boolean;
  onChange: (key: number, patch: Partial<Omit<LineItemDraft, "key">>) => void;
  onAdd: () => void;
  onRemove: (key: number) => void;
};

export default function ManualInvoiceLineItems({ items, disabled, onChange, onAdd, onRemove }: Props) {
  return (
    <fieldset className="admin-invoice-fieldset" disabled={disabled}>
      <legend className="admin-invoice-legend">Line items</legend>
      <div className="admin-invoice-lines">
        {items.map((item, index) => {
          const n = index + 1;
          const id = (field: string) => `inv-li-${item.key}-${field}`;
          return (
            <div key={item.key} className="admin-invoice-line" role="group" aria-label={`Line item ${n}`}>
              <span className="admin-invoice-line-no" aria-hidden="true">
                Line item {n}
              </span>
              <div className="admin-field admin-invoice-line-desc">
                <label htmlFor={id("desc")}>Description</label>
                <input
                  id={id("desc")}
                  className="admin-input"
                  required
                  maxLength={200}
                  value={item.description}
                  onChange={(e) => onChange(item.key, { description: e.target.value })}
                />
              </div>
              <div className="admin-field">
                <label htmlFor={id("hsn")}>HSN/SAC</label>
                <input
                  id={id("hsn")}
                  className="admin-input mono"
                  required
                  inputMode="numeric"
                  pattern="[0-9]{4,8}"
                  title="4–8 digits"
                  value={item.hsnSac}
                  onChange={(e) => onChange(item.key, { hsnSac: e.target.value })}
                />
              </div>
              <div className="admin-field">
                <label htmlFor={id("qty")}>Qty</label>
                <input
                  id={id("qty")}
                  className="admin-input"
                  required
                  type="number"
                  min={0.001}
                  step={0.001}
                  value={item.qty}
                  onChange={(e) => onChange(item.key, { qty: e.target.value })}
                />
              </div>
              <div className="admin-field">
                <label htmlFor={id("unit")}>Unit</label>
                <input
                  id={id("unit")}
                  className="admin-input"
                  required
                  maxLength={20}
                  value={item.unit}
                  onChange={(e) => onChange(item.key, { unit: e.target.value })}
                />
              </div>
              <div className="admin-field">
                <label htmlFor={id("rate")}>Rate ex-GST (₹)</label>
                <input
                  id={id("rate")}
                  className="admin-input"
                  required
                  type="number"
                  min={0.01}
                  step={0.01}
                  value={item.unitPriceRs}
                  onChange={(e) => onChange(item.key, { unitPriceRs: e.target.value })}
                />
              </div>
              <div className="admin-invoice-line-amount">
                <span className="admin-invoice-line-amount-label" aria-hidden="true">
                  Amount
                </span>
                <output aria-label={`Line item ${n} amount`}>{formatRupees(lineTaxablePaise(item))}</output>
              </div>
              <button
                type="button"
                className="admin-btn-danger admin-invoice-line-remove"
                onClick={() => onRemove(item.key)}
                disabled={items.length === 1}
                aria-label={`Remove line item ${n}`}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" />
                </svg>
                <span>Remove</span>
              </button>
            </div>
          );
        })}
      </div>
      <div className="admin-btn-row">
        <button type="button" className="admin-btn admin-btn-sm admin-btn-outline" onClick={onAdd}>
          Add line item
        </button>
      </div>
    </fieldset>
  );
}
