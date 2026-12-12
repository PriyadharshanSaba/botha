/** DELETE /api/admin/expenses/[id] — remove one expense. Auth: admin cookie. */

import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getAuthenticatedAdmin } from "@/app/lib/admin";
import { deleteExpenseItem } from "@/app/lib/admin/finance";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function DELETE(req: NextRequest, ctx: Ctx) {
  const admin = await getAuthenticatedAdmin(req);
  if (!admin) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { id } = await ctx.params;
  if (!(await deleteExpenseItem(id))) {
    return NextResponse.json({ error: "This expense was already removed" }, { status: 404 });
  }
  console.log(`[admin expenses] ${admin.email} removed ${id}`);
  return NextResponse.json({ success: true });
}
