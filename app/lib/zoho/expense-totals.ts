/**
 * Turn raw Zoho Books expense / bill records into expense line items and
 * per-month totals (paise).
 *
 * Month = the record's own `date` (bill / expense date), matching how the
 * dashboard dates income by invoice date. Amount = base-currency total
 * (bcy_total, else total), i.e. INR including GST.
 */

import type { ZohoExpenseSource } from "./config";

/** Bills in these states are not real spend. Expenses have no such states. */
const EXCLUDED_BILL_STATUSES = new Set(["draft", "void"]);

const DATE_RE = /^(\d{4}-\d{2})-\d{2}$/;

export type MonthTotal = { month: string; amountPaise: number; count: number };

export type ZohoExpenseItem = { date: string; description: string; amountPaise: number };

export type ZohoTotalsResult = { totals: MonthTotal[]; items: ZohoExpenseItem[]; skipped: number };

const MAX_DESCRIPTION = 200;

function describe(source: ZohoExpenseSource, rec: Record<string, unknown>): string {
  const text = (key: string) => (typeof rec[key] === "string" ? (rec[key] as string).trim() : "");
  const label =
    source === "bills"
      ? [text("vendor_name"), text("bill_number") && `bill ${text("bill_number")}`].filter(Boolean).join(" · ") || "Zoho bill"
      : text("description") || text("vendor_name") || text("account_name") || "Zoho expense";
  return label.slice(0, MAX_DESCRIPTION);
}

function amountOf(rec: Record<string, unknown>): number | null {
  for (const key of ["bcy_total", "total"]) {
    const v = rec[key];
    const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
    if (Number.isFinite(n)) return n;
  }
  return null;
}

/**
 * Itemise records and sum them into the given months. Records outside `months`, excluded
 * bills, and records with no usable date or positive amount are dropped (`skipped`
 * counts only the unusable ones).
 */
export function totalsByMonth(
  months: string[],
  records: { source: ZohoExpenseSource; rec: Record<string, unknown> }[]
): ZohoTotalsResult {
  const wanted = new Set(months);
  const acc = new Map<string, MonthTotal>();
  const items: ZohoExpenseItem[] = [];
  let skipped = 0;

  for (const { source, rec } of records) {
    if (source === "bills") {
      const status = typeof rec.status === "string" ? rec.status.toLowerCase() : "";
      if (EXCLUDED_BILL_STATUSES.has(status)) continue;
    }
    const date = typeof rec.date === "string" ? DATE_RE.exec(rec.date) : null;
    const amount = amountOf(rec);
    const amountPaise = amount === null ? 0 : Math.round(amount * 100);
    if (!date || amountPaise <= 0) {
      skipped++;
      continue;
    }
    const month = date[1];
    if (!wanted.has(month)) continue;
    const t = acc.get(month) ?? { month, amountPaise: 0, count: 0 };
    t.amountPaise += amountPaise;
    t.count += 1;
    acc.set(month, t);
    items.push({ date: date[0], description: describe(source, rec), amountPaise });
  }

  return { totals: months.filter((m) => acc.has(m)).map((m) => acc.get(m)!), items, skipped };
}

/** First and last calendar day ("YYYY-MM-DD") covering a list of "YYYY-MM" months. */
export function dateRangeForMonths(months: string[]): { start: string; end: string } {
  const sorted = [...months].sort();
  const [ly, lm] = sorted[sorted.length - 1].split("-").map(Number);
  const lastDay = new Date(Date.UTC(ly, lm, 0)).getUTCDate();
  return { start: `${sorted[0]}-01`, end: `${sorted[sorted.length - 1]}-${String(lastDay).padStart(2, "0")}` };
}
