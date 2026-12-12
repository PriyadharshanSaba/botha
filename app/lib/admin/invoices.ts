import { and, desc, eq, inArray, ne } from "drizzle-orm";
import { db as drizzle } from "@/app/lib/db/connection";
import { invoices } from "@/app/lib/db/schema";
import type { InvoiceBuyerType } from "@/app/lib/db/types";

export const INVOICE_BUYER_TYPES: readonly InvoiceBuyerType[] = ["subscriber", "manual"];

export type AdminInvoiceRow = {
  id: string;
  invoiceNumber: string | null;
  invoiceDate: string;
  buyerName: string;
  buyerGstin: string | null;
  buyerType: InvoiceBuyerType;
  status: string;
  totalPaise: number;
  hasPdf: boolean;
};

export function isInvoiceBuyerType(v: unknown): v is InvoiceBuyerType {
  return typeof v === "string" && (INVOICE_BUYER_TYPES as readonly string[]).includes(v);
}

/** Non-draft invoices (issued / paid / void), newest first. */
export async function listInvoices({
  limit = 100,
  buyerType,
}: { limit?: number; buyerType?: InvoiceBuyerType } = {}): Promise<AdminInvoiceRow[]> {
  const safeLimit = Math.max(1, Math.min(500, Math.floor(limit)));
  const notDraft = ne(invoices.status, "draft");

  const rows = await drizzle
    .select({
      id: invoices.id,
      invoiceNumber: invoices.invoiceNumber,
      invoiceDate: invoices.invoiceDate,
      buyerSnapshot: invoices.buyerSnapshot,
      buyerType: invoices.buyerType,
      status: invoices.status,
      totalPaise: invoices.totalPaise,
      pdfObjectKey: invoices.pdfObjectKey,
    })
    .from(invoices)
    .where(buyerType ? and(notDraft, eq(invoices.buyerType, buyerType)) : notDraft)
    .orderBy(desc(invoices.invoiceDate))
    .limit(safeLimit);

  return rows.map((r) => ({
    id: r.id,
    invoiceNumber: r.invoiceNumber,
    invoiceDate: r.invoiceDate.toISOString(),
    buyerName: r.buyerSnapshot.name,
    buyerGstin: r.buyerSnapshot.gstin ?? null,
    buyerType: r.buyerType,
    status: r.status,
    totalPaise: Number(r.totalPaise),
    hasPdf: r.pdfObjectKey !== null,
  }));
}

/**
 * Mark an issued invoice paid ('paid') or unpaid ('issued'). Only those two
 * states toggle — drafts and voided invoices are left untouched.
 * Returns the new status, or null if no toggleable invoice has that id.
 */
export async function setInvoicePaid(id: string, paid: boolean): Promise<"paid" | "issued" | null> {
  const next = paid ? "paid" : "issued";
  const updated = await drizzle
    .update(invoices)
    .set({ status: next })
    .where(and(eq(invoices.id, id), inArray(invoices.status, ["issued", "paid"])))
    .returning({ status: invoices.status });
  return updated.length === 0 ? null : next;
}
