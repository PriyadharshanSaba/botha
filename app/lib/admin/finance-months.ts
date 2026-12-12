/**
 * Pure helpers for the admin dashboard's monthly income vs expense tiles.
 * No DB access here — see finance.ts for the queries.
 *
 * Months are "YYYY-MM" keys in IST (Asia/Kolkata), matching how invoices
 * are dated for the business.
 */

export const MONTH_KEY_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
export const MAX_EXPENSE_PAISE = 100_000_000_00; // ₹10 crore per month: sanity cap

export type MonthIncomeRow = {
  month: string;
  invoicedPaise: number;   // taxable value (ex-GST) of issued + paid invoices
  unpaidPaise: number;     // taxable value of invoices still marked unpaid
};

export type ExpenseSource = "manual" | "zoho";

export type MonthExpenseRow = { month: string; amountPaise: number; note: string | null; source: ExpenseSource };

/** Income with no invoice, typed in by an admin. */
export type MonthOtherIncomeRow = { month: string; amountPaise: number; note: string | null };

export type MonthFinance = {
  month: string;
  incomePaise: number;       // invoiced + other income
  otherIncomePaise: number;
  otherIncomeNote: string | null;
  unpaidPaise: number;
  expensePaise: number;
  expenseNote: string | null;
  expenseRecorded: boolean;
  expenseSource: ExpenseSource | null;
  netPaise: number;
};

export class MonthAmountInputError extends Error {}

/** IST "YYYY-MM" for an instant. */
export function istMonthKey(now: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);
  const y = parts.find((p) => p.type === "year")!.value;
  const m = parts.find((p) => p.type === "month")!.value;
  return `${y}-${m}`;
}

/** Every IST month from `first` ("YYYY-MM") through `now`'s month, oldest first. */
export function monthKeysSince(first: string, now: Date): string[] {
  const monthIndex = (key: string) => {
    const [y, m] = key.split("-").map(Number);
    return y * 12 + (m - 1);
  };
  const last = monthIndex(istMonthKey(now));
  const keys: string[] = [];
  for (let idx = monthIndex(first); idx <= last; idx++) {
    const yy = Math.floor(idx / 12);
    const mm = (idx % 12) + 1;
    keys.push(`${yy}-${String(mm).padStart(2, "0")}`);
  }
  return keys;
}

/** Merge per-month income + expense rows onto a fixed month list. Missing months → 0. */
export function buildMonthlyFinance(
  months: string[],
  income: MonthIncomeRow[],
  expenses: MonthExpenseRow[],
  otherIncome: MonthOtherIncomeRow[]
): MonthFinance[] {
  const incomeBy = new Map(income.map((r) => [r.month, r]));
  const expenseBy = new Map(expenses.map((r) => [r.month, r]));
  const otherBy = new Map(otherIncome.map((r) => [r.month, r]));
  return months.map((month) => {
    const inc = incomeBy.get(month);
    const exp = expenseBy.get(month);
    const other = otherBy.get(month);
    const otherIncomePaise = other?.amountPaise ?? 0;
    const incomePaise = (inc?.invoicedPaise ?? 0) + otherIncomePaise;
    const expensePaise = exp?.amountPaise ?? 0;
    return {
      month,
      incomePaise,
      otherIncomePaise,
      otherIncomeNote: other?.note ?? null,
      unpaidPaise: inc?.unpaidPaise ?? 0,
      expensePaise,
      expenseNote: exp?.note ?? null,
      expenseRecorded: exp !== undefined,
      expenseSource: exp?.source ?? null,
      netPaise: incomePaise - expensePaise,
    };
  });
}

/** "2026-12" → "Dec 2026". */
export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-IN", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** Validate the admin's expense / other-income form body: { month, amountRs, note? }. */
export function parseMonthAmountInput(body: unknown): { month: string; amountPaise: number; note: string | null } {
  if (!body || typeof body !== "object") throw new MonthAmountInputError("Body must be an object");
  const b = body as Record<string, unknown>;

  if (typeof b.month !== "string" || !MONTH_KEY_RE.test(b.month)) {
    throw new MonthAmountInputError("month must be YYYY-MM");
  }
  if (typeof b.amountRs !== "number" || !Number.isFinite(b.amountRs) || b.amountRs < 0) {
    throw new MonthAmountInputError("amountRs must be a number ≥ 0");
  }
  const amountPaise = Math.round(b.amountRs * 100);
  if (amountPaise > MAX_EXPENSE_PAISE) throw new MonthAmountInputError("amountRs is too large");

  let note: string | null = null;
  if (b.note !== undefined && b.note !== null) {
    if (typeof b.note !== "string") throw new MonthAmountInputError("note must be text");
    const trimmed = b.note.trim();
    if (trimmed.length > 200) throw new MonthAmountInputError("note must be ≤ 200 characters");
    note = trimmed === "" ? null : trimmed;
  }
  return { month: b.month, amountPaise, note };
}
