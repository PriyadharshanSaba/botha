import { and, eq, inArray, sql } from "drizzle-orm";
import { db as drizzle } from "@/app/lib/db/connection";
import { monthlyExpenses, monthlyOtherIncome } from "@/app/lib/db/schema";
import {
  buildMonthlyFinance,
  monthKeysSince,
  type MonthFinance,
  type MonthIncomeRow,
  type MonthExpenseRow,
  type ExpenseSource,
} from "./finance-months";

/** First month on the dashboard: May 2026, when the first invoices went out. */
export const FINANCE_FIRST_MONTH = "2026-05";

/**
 * Income vs expense for every IST month since FINANCE_FIRST_MONTH (oldest first).
 *
 * Income = taxable value (ex-GST — GST collected is owed to the government,
 * not revenue) of issued + paid invoices, both tracks, dated in that month,
 * plus any admin-entered figure in monthly_other_income.
 * Expenses = the admin-entered figure in monthly_expenses.
 */
export async function getMonthlyFinance(now: Date = new Date()): Promise<MonthFinance[]> {
  const months = monthKeysSince(FINANCE_FIRST_MONTH, now);
  const first = months[0];
  const last = months[months.length - 1];

  const incomeRes = await drizzle.execute(sql`
    SELECT to_char(i.invoice_date AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM') AS month,
           COALESCE(SUM(i.taxable_total_paise), 0)::bigint AS invoiced,
           COALESCE(SUM(i.taxable_total_paise) FILTER (WHERE i.status = 'issued'), 0)::bigint AS unpaid
    FROM invoices i
    WHERE i.status IN ('issued', 'paid')
      AND to_char(i.invoice_date AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM')
          BETWEEN ${first} AND ${last}
    GROUP BY 1
  `);
  const income: MonthIncomeRow[] = (
    incomeRes.rows as { month: string; invoiced: string | number; unpaid: string | number }[]
  ).map((r) => ({ month: r.month, invoicedPaise: Number(r.invoiced), unpaidPaise: Number(r.unpaid) }));

  const expenseRows = await drizzle
    .select({
      month: monthlyExpenses.month,
      amountPaise: monthlyExpenses.amountPaise,
      note: monthlyExpenses.note,
      source: monthlyExpenses.source,
    })
    .from(monthlyExpenses)
    .where(sql`${monthlyExpenses.month} BETWEEN ${first} AND ${last}`);
  const expenses: MonthExpenseRow[] = expenseRows.map((r) => ({
    month: r.month,
    amountPaise: Number(r.amountPaise),
    note: r.note,
    source: r.source,
  }));

  const otherIncome = await drizzle
    .select({
      month: monthlyOtherIncome.month,
      amountPaise: monthlyOtherIncome.amountPaise,
      note: monthlyOtherIncome.note,
    })
    .from(monthlyOtherIncome)
    .where(sql`${monthlyOtherIncome.month} BETWEEN ${first} AND ${last}`);

  return buildMonthlyFinance(months, income, expenses, otherIncome);
}

/** Insert or replace one month's income that has no invoice. */
export async function upsertMonthlyOtherIncome(input: {
  month: string;
  amountPaise: number;
  note: string | null;
  updatedBy: string;
}): Promise<void> {
  const updatedAt = new Date();
  await drizzle
    .insert(monthlyOtherIncome)
    .values({ ...input, updatedAt })
    .onConflictDoUpdate({
      target: monthlyOtherIncome.month,
      set: { amountPaise: input.amountPaise, note: input.note, updatedBy: input.updatedBy, updatedAt },
    });
}

/** Insert or replace one month's expense total. */
export async function upsertMonthlyExpense(input: {
  month: string;
  amountPaise: number;
  note: string | null;
  updatedBy: string;
  source?: ExpenseSource;
}): Promise<void> {
  const now = new Date();
  const source = input.source ?? "manual";
  await drizzle
    .insert(monthlyExpenses)
    .values({ ...input, source, updatedAt: now })
    .onConflictDoUpdate({
      target: monthlyExpenses.month,
      set: { amountPaise: input.amountPaise, note: input.note, source, updatedBy: input.updatedBy, updatedAt: now },
    });
}

/** Remove Zoho-sourced months (in `months`) that Zoho no longer has records for. */
export async function deleteZohoExpenseMonths(months: string[]): Promise<number> {
  if (months.length === 0) return 0;
  const removed = await drizzle
    .delete(monthlyExpenses)
    .where(and(inArray(monthlyExpenses.month, months), eq(monthlyExpenses.source, "zoho")))
    .returning({ month: monthlyExpenses.month });
  return removed.length;
}
