/**
 * POST /api/admin/expenses  body { date: "YYYY-MM-DD", description: string, amountRs: number }
 *
 * Record one expense. It counts towards the month its date falls in on the
 * dashboard's income vs expense tiles. Bad input → 400 {error}.
 *
 * Auth: admin cookie.
 */

import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getAuthenticatedAdmin } from "@/app/lib/admin";
import { addExpenseItem } from "@/app/lib/admin/finance";
import { parseExpenseItemInput, MonthAmountInputError } from "@/app/lib/admin/finance-months";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const admin = await getAuthenticatedAdmin(req);
  if (!admin) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const body: unknown = await req.json().catch(() => null);
  let input;
  try {
    input = parseExpenseItemInput(body);
  } catch (err) {
    if (err instanceof MonthAmountInputError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    throw err;
  }

  const id = await addExpenseItem({ ...input, createdBy: admin.email });
  console.log(`[admin expenses] ${admin.email} added ${id}: ${input.date} ${input.amountPaise} paise`);
  return NextResponse.json({ id, ...input }, { status: 201 });
}
