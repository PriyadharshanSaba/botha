/**
 * PATCH /api/admin/invoices/:id  body { paid: boolean }
 *
 * Mark an invoice paid (status 'paid') or unpaid (status 'issued').
 * Drafts and voided invoices cannot be toggled → 404.
 *
 * Auth: admin cookie.
 */

import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getAuthenticatedAdmin } from "@/app/lib/admin";
import { setInvoicePaid } from "@/app/lib/admin/invoices";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const admin = await getAuthenticatedAdmin(req);
  if (!admin) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const body: unknown = await req.json().catch(() => null);
  const paid = (body as { paid?: unknown } | null)?.paid;
  if (typeof paid !== "boolean") {
    return NextResponse.json({ error: "paid must be true or false" }, { status: 400 });
  }

  const status = await setInvoicePaid(id, paid);
  if (status === null) {
    return NextResponse.json({ error: "Invoice not found or not toggleable" }, { status: 404 });
  }
  console.log(`[admin invoices] ${admin.email} marked ${id} ${status === "paid" ? "paid" : "unpaid"}`);
  return NextResponse.json({ id, status });
}
