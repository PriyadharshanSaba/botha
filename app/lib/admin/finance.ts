import { and, asc, between, eq, inArray, sql } from "drizzle-orm";
import { db as drizzle } from "@/app/lib/db/connection";
import { expenseItems, monthlyOtherIncome } from "@/app/lib/db/schema";
import {
  buildMonthlyFinance,
  expenseRowsFromItems,
  monthKeysSince,
  type ExpenseItem,
  type MonthFinanceDetail,
  type MonthIncomeRow,
} from "./finance-months";
import { dateRangeForMonths, type ZohoExpenseItem } from "@/app/lib/zoho/expense-totals";

/** First month on the dashboard: May 2026, when the first invoices went out. */
export const FINANCE_FIRST_MONTH = "2026-05";

/**
 * Income vs expense for every IST month since FINANCE_FIRST_MONTH (oldest first).
 *
 * Income = taxable value (ex-GST — GST collected is owed to the government,
 * not revenue) of issued + paid invoices, both tracks, dated in that month,
 * plus any admin-entered figure in monthly_other_income.
 * Expenses = the sum of that month's expense_items, listed with each month.
 */
export async function getMonthlyFinance(now: Date = new Date()): Promise<MonthFinanceDetail[]> {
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

  const range = dateRangeForMonths(months);
  const items: ExpenseItem[] = await drizzle
    .select({
      id: expenseItems.id,
      date: expenseItems.expenseDate,
      description: expenseItems.description,
      amountPaise: expenseItems.amountPaise,
      source: expenseItems.source,
    })
    .from(expenseItems)
    .where(between(expenseItems.expenseDate, range.start, range.end))
    .orderBy(asc(expenseItems.expenseDate), asc(expenseItems.createdAt), asc(expenseItems.id));

  const otherIncome = await drizzle
    .select({
      month: monthlyOtherIncome.month,
      amountPaise: monthlyOtherIncome.amountPaise,
      note: monthlyOtherIncome.note,
    })
    .from(monthlyOtherIncome)
    .where(sql`${monthlyOtherIncome.month} BETWEEN ${first} AND ${last}`);

  return buildMonthlyFinance(months, income, expenseRowsFromItems(items), otherIncome).map((m) => ({
    ...m,
    expenseItems: items.filter((i) => i.date.startsWith(m.month)),
  }));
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

/** Record one expense by hand. */
export async function addExpenseItem(input: {
  date: string;
  description: string;
  amountPaise: number;
  createdBy: string;
}): Promise<string> {
  const id = `exp_${crypto.randomUUID()}`;
  await drizzle.insert(expenseItems).values({
    id,
    expenseDate: input.date,
    description: input.description,
    amountPaise: input.amountPaise,
    source: "manual",
    createdBy: input.createdBy,
  });
  return id;
}

/** Delete one expense. False when it no longer exists. */
export async function deleteExpenseItem(id: string): Promise<boolean> {
  const removed = await drizzle.delete(expenseItems).where(eq(expenseItems.id, id)).returning({ id: expenseItems.id });
  return removed.length > 0;
}

/**
 * Store a Zoho sync covering `months`. Months Zoho has records for are
 * replaced entirely, hand-entered items included, so nothing is counted
 * twice; in the rest only earlier Zoho items are removed. Returns how many
 * months were cleared that way.
 */
export async function replaceWithZohoItems(
  months: string[],
  items: ZohoExpenseItem[],
  createdBy: string
): Promise<number> {
  const monthOf = sql<string>`to_char(${expenseItems.expenseDate}, 'YYYY-MM')`;
  const withData = [...new Set(items.map((i) => i.date.slice(0, 7)))];
  const without = months.filter((m) => !withData.includes(m));

  return drizzle.transaction(async (tx) => {
    if (withData.length > 0) {
      await tx.delete(expenseItems).where(inArray(monthOf, withData));
      await tx.insert(expenseItems).values(
        items.map((i) => ({
          id: `exp_${crypto.randomUUID()}`,
          expenseDate: i.date,
          description: i.description,
          amountPaise: i.amountPaise,
          source: "zoho" as const,
          createdBy,
        }))
      );
    }
    if (without.length === 0) return 0;
    const removed = await tx
      .delete(expenseItems)
      .where(and(inArray(monthOf, without), eq(expenseItems.source, "zoho")))
      .returning({ month: monthOf });
    return new Set(removed.map((r) => r.month)).size;
  });
}
