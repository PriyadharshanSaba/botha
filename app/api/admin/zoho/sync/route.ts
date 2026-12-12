/**
 * POST /api/admin/zoho/sync — pull the dashboard months' expenses / bills
 * from Zoho Books into monthly_expenses (source='zoho').
 *
 * 409 when Zoho isn't configured, 400 on a broken config, 502 when Zoho
 * rejects the call. Auth: admin cookie.
 */

import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getAuthenticatedAdmin } from "@/app/lib/admin";
import { syncZohoExpenses } from "@/app/lib/admin/zoho-sync";
import { ZohoConfigError } from "@/app/lib/zoho/config";
import { ZohoApiError } from "@/app/lib/zoho/books-client";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const admin = await getAuthenticatedAdmin(req);
  if (!admin) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    const result = await syncZohoExpenses(admin.email);
    if (!result) {
      return NextResponse.json({ error: "Zoho Books is not connected yet" }, { status: 409 });
    }
    console.log(
      `[admin zoho] ${admin.email} synced ${result.months.length} month(s), cleared ${result.clearedMonths}, skipped ${result.skippedRecords} record(s)`
    );
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof ZohoConfigError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    if (err instanceof ZohoApiError) {
      console.error(`[admin zoho] sync failed (by ${admin.email}):`, err.message);
      return NextResponse.json({ error: err.message }, { status: 502 });
    }
    console.error(`[admin zoho] sync failed (by ${admin.email}):`, err);
    return NextResponse.json({ error: "Zoho sync failed" }, { status: 500 });
  }
}
