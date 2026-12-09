/**
 * GET  /api/admin/invoices?limit=100&buyerType=manual — list non-draft invoices.
 * POST /api/admin/invoices — issue a manual invoice to an external client.
 *
 * POST is irreversible: it consumes the next number on the CFO & services
 * track (BV/CFO/2627/NNNN). Bad input → 400 {error}; anything else → 500 (logged).
 *
 * Auth: admin cookie.
 */

import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getAuthenticatedAdmin } from "@/app/lib/admin";
import { listInvoices, isInvoiceBuyerType } from "@/app/lib/admin/invoices";
import { parseManualInvoiceForm } from "@/app/lib/admin/manual-invoice-form";
import { issueManualInvoice, ManualInvoiceValidationError } from "@/app/lib/billing/issue";

export const dynamic = "force-dynamic";
export const maxDuration = 300;     // PDF gen is slow; allow up to 5 min

export async function GET(req: NextRequest) {
  const admin = await getAuthenticatedAdmin(req);
  if (!admin) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const params = req.nextUrl.searchParams;
  const limitParam = Number(params.get("limit") ?? "100");
  const limit = Number.isFinite(limitParam) ? limitParam : 100;
  const buyerTypeParam = params.get("buyerType");
  if (buyerTypeParam !== null && !isInvoiceBuyerType(buyerTypeParam)) {
    return NextResponse.json({ error: "buyerType must be subscriber or manual" }, { status: 400 });
  }

  const invoices = await listInvoices({ limit, buyerType: buyerTypeParam ?? undefined });
  return NextResponse.json({ invoices });
}

export async function POST(req: NextRequest) {
  const admin = await getAuthenticatedAdmin(req);
  if (!admin) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const body: unknown = await req.json().catch(() => null);

  try {
    const input = parseManualInvoiceForm(body);
    const result = await issueManualInvoice(input);
    console.log(
      `[admin invoices] ${admin.email} issued ${result.invoiceNumber} (${result.invoiceId}) total_paise=${result.totalPaise}`
    );
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    if (err instanceof ManualInvoiceValidationError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    console.error(`[admin invoices] manual issue failed (by ${admin.email}):`, err);
    return NextResponse.json({ error: "Could not issue invoice" }, { status: 500 });
  }
}
