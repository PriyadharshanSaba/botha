/**
 * Import a CFO & services invoice that was issued OUTSIDE the app (its PDF
 * already exists and was sent to the client) into the invoices ledger.
 *
 * Unlike issueManualInvoice() this never consumes a counter number: the
 * invoice already has one. The original PDF is stored as-is (never
 * re-rendered — notes.importedPdf guards it from PDF regeneration), and the
 * stated totals must match what our own tax engine computes, so a
 * transcription slip is caught before anything is written.
 *
 * prepareImportedManualInvoice() is pure (unit-tested); importManualInvoice()
 * does the DB + R2 writes.
 */

import crypto from "crypto";
import { eq, sql } from "drizzle-orm";
import type { InvoiceNotes } from "@/app/lib/db/types";
import {
  validateManualInvoiceInput,
  buildManualLineItems,
  ManualInvoiceValidationError,
  type IssueManualInvoiceInput,
} from "./manual-invoice";
import { buildManualBuyerSnapshot } from "./snapshot";
import { cloneSupplier, CURRENT_SUPPLIER } from "./supplier";
import { computeInvoiceTax } from "./tax";
import { indianFY, compactFY, counterKey } from "./fy";

export type ImportedInvoiceTotals = {
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalPaise: number;
};

export type ImportManualInvoiceInput = Omit<IssueManualInvoiceInput, "invoiceDate"> & {
  invoiceNumber: string;
  invoiceDate: Date;
  /** Totals exactly as printed on the original PDF. */
  stated: ImportedInvoiceTotals;
};

/** BV/CFO/2627/0002 (current format) or BV/CFO/2026-27/0001 (early format). */
const CFO_NUMBER_RE = /^BV\/CFO\/(\d{4}|\d{4}-\d{2})\/(\d{4})$/;

function fail(message: string): never {
  throw new ManualInvoiceValidationError(message);
}

/** Validate + build the row for an imported invoice. Pure. */
export function prepareImportedManualInvoice(input: ImportManualInvoiceInput) {
  const valid = validateManualInvoiceInput(input);

  const number = typeof input.invoiceNumber === "string" ? input.invoiceNumber.trim() : "";
  const m = CFO_NUMBER_RE.exec(number);
  if (!m) fail(`invoiceNumber "${number}" is not a CFO & services number (BV/CFO/2627/NNNN)`);

  const fy = indianFY(valid.invoiceDate);
  const expectedFyPart = m[1].includes("-") ? fy : compactFY(fy);
  if (m[1] !== expectedFyPart) {
    fail(`invoiceNumber "${number}" is not in FY ${fy}, the FY of its invoice date`);
  }
  const seq = Number(m[2]);
  if (seq < 1) fail(`invoiceNumber "${number}" has sequence 0`);

  const buyer = buildManualBuyerSnapshot(valid.buyer);
  const supplier = cloneSupplier();
  const { lineItems, taxablePaise } = buildManualLineItems(valid.lineItems);
  const tax = computeInvoiceTax(taxablePaise, buyer.stateCode, CURRENT_SUPPLIER);

  const computed: ImportedInvoiceTotals = {
    taxablePaise: tax.taxableTotalPaise,
    cgstPaise: tax.cgstPaise,
    sgstPaise: tax.sgstPaise,
    igstPaise: tax.igstPaise,
    totalPaise: tax.totalPaise,
  };
  for (const k of Object.keys(computed) as (keyof ImportedInvoiceTotals)[]) {
    if (input.stated?.[k] !== computed[k]) {
      fail(`${number}: stated ${k} ${input.stated?.[k]} ≠ computed ${computed[k]} — check the line items`);
    }
  }

  const notes: InvoiceNotes = {
    series: "cfo",
    importedPdf: true,
    ...(valid.narration ? { narration: valid.narration } : {}),
    ...(valid.paymentSchedule ? { paymentSchedule: valid.paymentSchedule } : {}),
  };

  return {
    invoiceNumber: number,
    seq,
    fy,
    invoiceDate: valid.invoiceDate,
    buyer,
    supplier,
    lineItems,
    tax,
    notes,
  };
}

export type ImportManualInvoiceResult = { invoiceId: string; invoiceNumber: string; pdfObjectKey: string };

/**
 * Write an imported invoice: uploads the original PDF, then inserts the row
 * (status 'issued' = unpaid; CFO invoices are post-paid). Refuses a number
 * that already exists or that the CFO counter has not reached yet (which a
 * future app-issued invoice would then collide with).
 */
export async function importManualInvoice(
  input: ImportManualInvoiceInput,
  pdf: Buffer
): Promise<ImportManualInvoiceResult> {
  if (pdf.subarray(0, 5).toString("latin1") !== "%PDF-") fail("the file is not a PDF");
  const p = prepareImportedManualInvoice(input);

  const { db: drizzle } = await import("@/app/lib/db/connection");
  const { invoices } = await import("@/app/lib/db/schema");
  const { uploadInvoicePdf } = await import("./storage");

  const existing = await drizzle
    .select({ id: invoices.id })
    .from(invoices)
    .where(eq(invoices.invoiceNumber, p.invoiceNumber))
    .limit(1);
  if (existing.length) fail(`${p.invoiceNumber} is already in the ledger (${existing[0].id})`);

  const ctr = await drizzle.execute(sql`
    SELECT last_seq FROM invoice_counters WHERE fy = ${counterKey("cfo", p.fy)}
  `);
  const lastSeq = Number((ctr.rows[0] as { last_seq?: number } | undefined)?.last_seq ?? 0);
  if (p.seq > lastSeq) {
    fail(`${p.invoiceNumber}: sequence ${p.seq} is beyond the CFO counter (${lastSeq}) — the app would reissue it`);
  }

  const invoiceId = `inv_${crypto.randomUUID()}`;
  // Upload first: if the insert then fails, an orphan object is harmless,
  // whereas a row pointing at a missing PDF is not.
  const pdfObjectKey = await uploadInvoicePdf(invoiceId, pdf);

  await drizzle.insert(invoices).values({
    id: invoiceId,
    invoiceNumber: p.invoiceNumber,
    userId: null,
    buyerType: "manual",
    subscriptionId: null,
    invoiceDate: p.invoiceDate,
    status: "issued",
    buyerSnapshot: p.buyer,
    supplierSnapshot: p.supplier,
    lineItems: p.lineItems,
    placeOfSupply: p.tax.placeOfSupply,
    taxableTotalPaise: p.tax.taxableTotalPaise,
    cgstPaise: p.tax.cgstPaise,
    sgstPaise: p.tax.sgstPaise,
    igstPaise: p.tax.igstPaise,
    totalPaise: p.tax.totalPaise,
    razorpayOrderId: null,
    razorpayPaymentId: null,
    notes: p.notes,
    pdfObjectKey,
    issuedAt: p.invoiceDate,
  });

  return { invoiceId, invoiceNumber: p.invoiceNumber, pdfObjectKey };
}
