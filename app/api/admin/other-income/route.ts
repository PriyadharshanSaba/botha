/**
 * PUT /api/admin/other-income  body { month: "YYYY-MM", amountRs: number, note?: string }
 *
 * Set (insert or replace) one month's income that has no invoice, for the
 * dashboard's income vs expense tiles. Bad input → 400 {error}.
 *
 * Auth: admin cookie.
 */

import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getAuthenticatedAdmin } from "@/app/lib/admin";
import { upsertMonthlyOtherIncome } from "@/app/lib/admin/finance";
import { parseMonthAmountInput, MonthAmountInputError } from "@/app/lib/admin/finance-months";

export const dynamic = "force-dynamic";

export async function PUT(req: NextRequest) {
  const admin = await getAuthenticatedAdmin(req);
  if (!admin) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const body: unknown = await req.json().catch(() => null);
  let input;
  try {
    input = parseMonthAmountInput(body);
  } catch (err) {
    if (err instanceof MonthAmountInputError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    throw err;
  }

  await upsertMonthlyOtherIncome({ ...input, updatedBy: admin.email });
  console.log(`[admin other-income] ${admin.email} set ${input.month} = ${input.amountPaise} paise`);
  return NextResponse.json(input);
}
