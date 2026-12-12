/**
 * Manual (non-subscriber) invoice — pure input validation + line-item math.
 *
 * No DB / config access here so it can be unit-tested directly; the write
 * path lives in issue.ts issueManualInvoice().
 *
 * Money: callers give rupees (unitPriceRs, up to 2 decimals). Everything is
 * converted to integer paise once, per line, and summed in paise — the tax
 * engine (tax.ts) only ever sees integer paise.
 */

import type { InvoiceLineItem } from "@/app/lib/db/types";
import { getStateCode, GST_STATE_CODES } from "./state-codes";

export type ManualInvoiceBuyer = {
  name: string;
  email?: string;
  gstin?: string;
  pan?: string;
  address?: { line1: string; line2?: string; city: string; state: string; pincode: string; country?: string };
};

export type ManualInvoiceLineItemInput = {
  description: string;
  hsnSac: string;
  qty: number;
  unit: string;
  unitPriceRs: number;
};

export type IssueManualInvoiceInput = {
  buyer: ManualInvoiceBuyer;
  lineItems: ManualInvoiceLineItemInput[];
  narration?: string;
  paymentSchedule?: string;        // printed in Payment Details
  invoiceDate?: Date;               // default now
};

export type IssueManualInvoiceResult = {
  invoiceId: string;
  invoiceNumber: string;
  totalPaise: number;
  pdfObjectKey: string | null;
};

/** Thrown for bad caller input — API routes map this to HTTP 400. */
export class ManualInvoiceValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ManualInvoiceValidationError";
  }
}

/* ─── format rules ────────────────────────────────────────────────────── */

export const GSTIN_PATTERN   = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const PAN_PATTERN     = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const HSN_SAC_PATTERN        = /^[0-9]{4,8}$/;
const INDIAN_PINCODE_PATTERN = /^[1-9][0-9]{5}$/;
const EMAIL_PATTERN          = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const MAX_NARRATION_CHARS = 2000;
const MAX_PAYMENT_SCHEDULE_CHARS = 500;
const MAX_LINE_ITEMS      = 50;
/** invoices.*_paise columns are Postgres INTEGER (int32). */
const MAX_INT_PAISE       = 2_147_483_647;

/* ─── normalised (validated) shapes ───────────────────────────────────── */

export type NormalisedManualBuyer = {
  name: string;
  email?: string;
  gstin?: string;
  pan?: string;
  address?: { line1: string; line2?: string; city: string; state: string; pincode: string; country: string };
};

export type NormalisedManualInvoiceInput = {
  buyer: NormalisedManualBuyer;
  lineItems: ManualInvoiceLineItemInput[];
  narration?: string;
  paymentSchedule?: string;        // printed in Payment Details
  invoiceDate: Date;
};

/* ─── helpers ─────────────────────────────────────────────────────────── */

function fail(message: string): never {
  throw new ManualInvoiceValidationError(message);
}

function optionalTrimmed(v: unknown, field: string): string | undefined {
  if (v === undefined || v === null) return undefined;
  if (typeof v !== "string") fail(`${field} must be a string`);
  const t = v.trim();
  return t === "" ? undefined : t;
}

function requiredTrimmed(v: unknown, field: string): string {
  const t = optionalTrimmed(v, field);
  if (!t) fail(`${field} is required`);
  return t;
}

/** Rupee amount → integer paise; rejects more than 2 decimal places. */
export function rupeesToPaise(rs: number, field: string): number {
  if (typeof rs !== "number" || !Number.isFinite(rs)) fail(`${field} must be a finite number`);
  if (rs < 0) fail(`${field} must be ≥ 0`);
  const paise = Math.round(rs * 100);
  if (Math.abs(rs * 100 - paise) > 1e-6) fail(`${field} must have at most 2 decimal places`);
  if (paise > MAX_INT_PAISE) fail(`${field} is too large`);
  return paise;
}

/* ─── validation ──────────────────────────────────────────────────────── */

function validateBuyer(raw: unknown): NormalisedManualBuyer {
  if (!raw || typeof raw !== "object") fail("buyer is required");
  const b = raw as Record<string, unknown>;

  const name  = requiredTrimmed(b.name, "buyer.name");
  const email = optionalTrimmed(b.email, "buyer.email");
  if (email && !EMAIL_PATTERN.test(email)) fail(`buyer.email is not a valid email address: "${email}"`);

  const gstin = optionalTrimmed(b.gstin, "buyer.gstin")?.toUpperCase();
  if (gstin && !GSTIN_PATTERN.test(gstin)) fail(`buyer.gstin is not a valid 15-character GSTIN: "${gstin}"`);
  if (gstin && !Object.values(GST_STATE_CODES).includes(gstin.slice(0, 2))) {
    fail(`buyer.gstin state code "${gstin.slice(0, 2)}" is not a recognised GST state code`);
  }

  const pan = optionalTrimmed(b.pan, "buyer.pan")?.toUpperCase();
  if (pan && !PAN_PATTERN.test(pan)) fail(`buyer.pan is not a valid PAN: "${pan}"`);
  if (pan && gstin && gstin.slice(2, 12) !== pan) fail("buyer.pan does not match the PAN embedded in buyer.gstin");

  let address: NormalisedManualBuyer["address"];
  if (b.address !== undefined && b.address !== null) {
    if (typeof b.address !== "object") fail("buyer.address must be an object");
    const a = b.address as Record<string, unknown>;
    const country = optionalTrimmed(a.country, "buyer.address.country") ?? "India";
    // Export of services needs LUT / zero-rating handling the tax engine
    // does not implement — refuse rather than issue a wrong-tax invoice.
    if (country.toLowerCase() !== "india") {
      fail(`buyer.address.country "${country}" is not supported — manual invoices support Indian buyers only`);
    }
    const pincode = requiredTrimmed(a.pincode, "buyer.address.pincode");
    if (!INDIAN_PINCODE_PATTERN.test(pincode)) {
      fail(`buyer.address.pincode must be a 6-digit Indian PIN code: "${pincode}"`);
    }
    const state = requiredTrimmed(a.state, "buyer.address.state");
    // Without a GSTIN the address state is the only place-of-supply source.
    if (!gstin && !getStateCode(state)) {
      fail(`buyer.address.state "${state}" is not a recognised Indian state / union territory`);
    }
    address = {
      line1: requiredTrimmed(a.line1, "buyer.address.line1"),
      line2: optionalTrimmed(a.line2, "buyer.address.line2"),
      city: requiredTrimmed(a.city, "buyer.address.city"),
      state,
      pincode,
      country: "India",
    };
  }

  // Place of supply needs a buyer location: GSTIN state prefix or address.
  if (!gstin && !address) fail("buyer needs a GSTIN or an address (required to determine place of supply)");

  return { name, email, gstin, pan, address };
}

function validateLineItem(raw: unknown, i: number): ManualInvoiceLineItemInput {
  const f = `lineItems[${i}]`;
  if (!raw || typeof raw !== "object") fail(`${f} must be an object`);
  const li = raw as Record<string, unknown>;

  const description = requiredTrimmed(li.description, `${f}.description`);
  const hsnSac      = requiredTrimmed(li.hsnSac, `${f}.hsnSac`);
  if (!HSN_SAC_PATTERN.test(hsnSac)) fail(`${f}.hsnSac must be a 4-8 digit HSN/SAC code: "${hsnSac}"`);
  const unit        = requiredTrimmed(li.unit, `${f}.unit`);

  const qty = li.qty;
  if (typeof qty !== "number" || !Number.isFinite(qty)) fail(`${f}.qty must be a finite number`);
  if (qty <= 0) fail(`${f}.qty must be > 0`);

  const unitPriceRs = li.unitPriceRs;
  if (typeof unitPriceRs !== "number") fail(`${f}.unitPriceRs must be a finite number`);
  rupeesToPaise(unitPriceRs, `${f}.unitPriceRs`);

  return { description, hsnSac, qty, unit, unitPriceRs };
}

/**
 * Validates + normalises (trim, uppercase GSTIN/PAN, defaults) manual invoice
 * input. Throws ManualInvoiceValidationError with a field-specific message.
 */
export function validateManualInvoiceInput(
  raw: IssueManualInvoiceInput,
  now: Date = new Date()
): NormalisedManualInvoiceInput {
  if (!raw || typeof raw !== "object") fail("input is required");

  const buyer = validateBuyer(raw.buyer);

  if (!Array.isArray(raw.lineItems) || raw.lineItems.length === 0) fail("at least one line item is required");
  if (raw.lineItems.length > MAX_LINE_ITEMS) fail(`at most ${MAX_LINE_ITEMS} line items are allowed`);
  const lineItems = raw.lineItems.map(validateLineItem);

  const narration = optionalTrimmed(raw.narration, "narration");
  if (narration && narration.length > MAX_NARRATION_CHARS) {
    fail(`narration must be at most ${MAX_NARRATION_CHARS} characters`);
  }

  const invoiceDate = raw.invoiceDate ?? now;
  if (!(invoiceDate instanceof Date) || Number.isNaN(invoiceDate.getTime())) fail("invoiceDate must be a valid Date");

  const paymentSchedule = optionalTrimmed(raw.paymentSchedule, "paymentSchedule");
  if (paymentSchedule && paymentSchedule.length > MAX_PAYMENT_SCHEDULE_CHARS) {
    fail(`paymentSchedule must be at most ${MAX_PAYMENT_SCHEDULE_CHARS} characters`);
  }

  return { buyer, lineItems, narration, paymentSchedule, invoiceDate };
}

/* ─── line-item math ──────────────────────────────────────────────────── */

export type ManualLineItemTotals = {
  lineItems: InvoiceLineItem[];
  taxablePaise: number;
};

/**
 * Per line: taxable paise = round(qty × unit price in paise). Lines are summed
 * in integer paise so the invoice taxable total equals the sum of the rows
 * shown on the PDF exactly. Rejects a zero or int32-overflowing total.
 */
export function buildManualLineItems(items: ManualInvoiceLineItemInput[]): ManualLineItemTotals {
  let taxablePaise = 0;
  const lineItems: InvoiceLineItem[] = items.map((li, i) => {
    const unitPaise = rupeesToPaise(li.unitPriceRs, `lineItems[${i}].unitPriceRs`);
    const linePaise = Math.round(li.qty * unitPaise);
    taxablePaise += linePaise;
    return {
      description: li.description,
      hsnSac: li.hsnSac,
      qty: li.qty,
      unit: li.unit,
      unitPriceRs: unitPaise / 100,
      taxableRs: linePaise / 100,
    };
  });

  if (taxablePaise <= 0) fail("invoice taxable total must be greater than zero");
  // Total incl. 18% GST must still fit the INTEGER total_paise column.
  if (Math.round(taxablePaise * 1.18) > MAX_INT_PAISE) fail("invoice total is too large");

  return { lineItems, taxablePaise };
}
