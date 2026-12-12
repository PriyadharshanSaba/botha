import { sql } from "drizzle-orm";
import { db as drizzle } from "@/app/lib/db/connection";
import { monthlyExpenses } from "@/app/lib/db/schema";
import {
  buildMonthlyFinance,
  lastMonthKeys,
  type MonthFinance,
  type MonthIncomeRow,
  type MonthExpenseRow,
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
    .select({ month: monthlyExpenses.month, amountPaise: monthlyExpenses.amountPaise, note: monthlyExpenses.note })
    .from(monthlyExpenses)
    .where(sql`${monthlyExpenses.month} BETWEEN ${first} AND ${last}`);
  const expenses: MonthExpenseRow[] = expenseRows.map((r) => ({
    month: r.month,
    amountPaise: Number(r.amountPaise),
    note: r.note,
  }));

  return buildMonthlyFinance(months, income, expenses);
}

/** Insert or replace one month's expense total. */
export async function upsertMonthlyExpense(input: {
  month: string;
  amountPaise: number;
  note: string | null;
  updatedBy: string;
}): Promise<void> {
  const now = new Date();
  await drizzle
    .insert(monthlyExpenses)
    .values({ ...input, updatedAt: now })
    .onConflictDoUpdate({
      target: monthlyExpenses.month,
      set: { amountPaise: input.amountPaise, note: input.note, updatedBy: input.updatedBy, updatedAt: now },
    });
}
