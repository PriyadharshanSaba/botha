import { and, eq, inArray, sql } from "drizzle-orm";
import { db as drizzle } from "@/app/lib/db/connection";
import { monthlyExpenses } from "@/app/lib/db/schema";
import {
  buildMonthlyFinance,
  lastMonthKeys,
  type MonthFinance,
  type MonthIncomeRow,
  type MonthExpenseRow,
  type ExpenseSource,
} from "./finance-months";

export const FINANCE_MONTHS = 6;

/**
 * Income vs expense for the last FINANCE_MONTHS IST months (oldest first).
 *
 * Income = taxable value (ex-GST — GST collected is owed to the government,
 * not revenue) of issued + paid invoices, both tracks, dated in that month.
 * Expenses = the admin-entered figure in monthly_expenses.
 */
export async function getMonthlyFinance(now: Date = new Date()): Promise<MonthFinance[]> {
  const months = lastMonthKeys(now, FINANCE_MONTHS);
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

  return buildMonthlyFinance(months, income, expenses);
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
