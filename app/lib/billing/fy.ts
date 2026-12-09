/**
 * Indian Financial Year helper.
 * FY runs April 1 → March 31. Examples:
 *   2026-04-01 → "2026-27"
 *   2026-03-31 → "2025-26"
 *   2027-01-15 → "2026-27"
 *
 * Uses UTC internally so identical date strings produce identical FYs across
 * server timezones. Callers convert IST-sensitive timestamps before passing in
 * if needed; for invoice issuance, server clock UTC is fine — invoices are
 * legally dated by the server timestamp.
 */
export function indianFY(d: Date): string {
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();          // 0-indexed; April = 3
  const startYear = m >= 3 ? y : y - 1;
  return `${startYear}-${String(startYear + 1).slice(2)}`;
}

/**
 * Invoice number series (billing tracks). Each has its own invoice_counters
 * row per FY, and they never share numbers.
 *   bv  — Personal Finance course (subscriber checkout only): BV/2026-27/0001
 *   cfo — CFO & other services (manual / admin-issued):        BV/CFO/2627/0001
 */
export type InvoiceSeries = "bv" | "cfo";

export const INVOICE_SERIES: readonly InvoiceSeries[] = ["bv", "cfo"];

export function isInvoiceSeries(v: unknown): v is InvoiceSeries {
  return v === "bv" || v === "cfo";
}

/**
 * invoice_counters.fy key for a series + FY.
 * 'bv' keeps the bare FY ("2026-27") so pre-series counter rows stay valid;
 * 'cfo' is namespaced ("cfo:2026-27") — matches the live counter row.
 */
export function counterKey(series: InvoiceSeries, fy: string): string {
  return series === "bv" ? fy : `${series}:${fy}`;
}

/**
 * Format full invoice number from FY + sequence + series.
 *
 * GST cap: invoice number ≤ 16 chars.
 *   bv:  `BV/2026-27/` is 11 chars → 5 left for the sequence, ceiling 99999/FY.
 *        4-digit padding for 1-9999 (BV/2026-27/0001); 10000+ unpadded.
 *   cfo: `BV/CFO/2627/` is 12 chars (compact FY, no hyphen) → exactly 4 left,
 *        ceiling 9999/FY. Matches the numbers already live (BV/CFO/2627/0004).
 */
export function formatInvoiceNumber(fy: string, seq: number, series: InvoiceSeries = "bv"): string {
  const max = series === "cfo" ? 9999 : 99999;
  if (!Number.isInteger(seq) || seq < 1 || seq > max) {
    throw new Error(`invoice sequence out of range for ${series} series: ${seq}`);
  }
  const padded = String(seq).padStart(4, "0");
  return series === "cfo"
    ? `BV/CFO/${compactFY(fy)}/${padded}`
    : `BV/${fy}/${padded}`;
}

/** "2026-27" → "2627". */
export function compactFY(fy: string): string {
  const m = /^\d{2}(\d{2})-(\d{2})$/.exec(fy);
  if (!m) throw new Error(`invalid FY: ${fy}`);
  return `${m[1]}${m[2]}`;
}
