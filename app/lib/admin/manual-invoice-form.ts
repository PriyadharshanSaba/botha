/**
 * Pure parser for the admin "issue manual invoice" JSON body.
 *
 * Trims strings, coerces numeric strings, drops empty optional fields and
 * rejects anything malformed with ManualInvoiceValidationError (→ HTTP 400).
 * No I/O — unit-tested in manual-invoice-form.test.ts.
 */

import {
  ManualInvoiceValidationError,
  type IssueManualInvoiceInput,
  type ManualInvoiceBuyer,
  type ManualInvoiceLineItemInput,
} from "@/app/lib/billing/issue";

export const MAX_LINE_ITEMS = 50;
export const MAX_NARRATION_LENGTH = 2000;
export const MAX_PAYMENT_SCHEDULE_LENGTH = 500;
const MAX_TEXT_LENGTH = 200;

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const PINCODE_RE = /^[1-9][0-9]{5}$/;
const HSN_SAC_RE = /^[0-9]{4,8}$/;

function fail(message: string): never {
  throw new ManualInvoiceValidationError(message);
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Trimmed string, or undefined when missing/blank. Rejects non-strings. */
function optionalText(v: unknown, field: string, maxLength = MAX_TEXT_LENGTH): string | undefined {
  if (v === undefined || v === null) return undefined;
  if (typeof v !== "string") fail(`${field} must be a string`);
  const s = v.trim();
  if (s === "") return undefined;
  if (s.length > maxLength) fail(`${field} must be at most ${maxLength} characters`);
  return s;
}

function requiredText(v: unknown, field: string, maxLength = MAX_TEXT_LENGTH): string {
  const s = optionalText(v, field, maxLength);
  if (s === undefined) fail(`${field} is required`);
  return s;
}

/** Accepts a finite number or a numeric string. */
function toNumber(v: unknown, field: string): number {
  if (typeof v === "number") {
    if (!Number.isFinite(v)) fail(`${field} must be a number`);
    return v;
  }
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v.trim());
    if (!Number.isFinite(n)) fail(`${field} must be a number`);
    return n;
  }
  fail(`${field} is required`);
}

function hasAtMostDecimals(n: number, places: number): boolean {
  const scaled = n * 10 ** places;
  return Math.abs(scaled - Math.round(scaled)) < 1e-6;
}

function parseAddress(v: unknown): ManualInvoiceBuyer["address"] {
  if (v === undefined || v === null) return undefined;
  if (!isRecord(v)) fail("buyer.address must be an object");

  const line1 = optionalText(v.line1, "buyer.address.line1");
  const line2 = optionalText(v.line2, "buyer.address.line2");
  const city = optionalText(v.city, "buyer.address.city");
  const state = optionalText(v.state, "buyer.address.state");
  const pincode = optionalText(v.pincode, "buyer.address.pincode");
  const country = optionalText(v.country, "buyer.address.country");

  if (!line1 && !line2 && !city && !state && !pincode && !country) return undefined;

  if (!line1) fail("buyer.address.line1 is required when an address is given");
  if (!city) fail("buyer.address.city is required when an address is given");
  if (!state) fail("buyer.address.state is required when an address is given");
  if (!pincode) fail("buyer.address.pincode is required when an address is given");

  // Manual invoices support Indian buyers only (enforced in billing/manual-invoice.ts).
  if (!PINCODE_RE.test(pincode)) fail("buyer.address.pincode must be a 6-digit Indian PIN code");

  return {
    line1,
    ...(line2 ? { line2 } : {}),
    city,
    state,
    pincode,
    ...(country ? { country } : {}),
  };
}

function parseBuyer(v: unknown): ManualInvoiceBuyer {
  if (!isRecord(v)) fail("buyer is required");

  const name = requiredText(v.name, "buyer.name");

  const email = optionalText(v.email, "buyer.email")?.toLowerCase();
  if (email && !EMAIL_RE.test(email)) fail("buyer.email is not a valid email address");

  const gstin = optionalText(v.gstin, "buyer.gstin")?.toUpperCase();
  if (gstin && !GSTIN_RE.test(gstin)) fail("buyer.gstin is not a valid 15-character GSTIN");

  const pan = optionalText(v.pan, "buyer.pan")?.toUpperCase();
  if (pan && !PAN_RE.test(pan)) fail("buyer.pan is not a valid 10-character PAN");

  const address = parseAddress(v.address);

  return {
    name,
    ...(email ? { email } : {}),
    ...(gstin ? { gstin } : {}),
    ...(pan ? { pan } : {}),
    ...(address ? { address } : {}),
  };
}

function parseLineItem(v: unknown, index: number): ManualInvoiceLineItemInput {
  const prefix = `lineItems[${index}]`;
  if (!isRecord(v)) fail(`${prefix} must be an object`);

  const description = requiredText(v.description, `${prefix}.description`);

  const hsnSac = requiredText(v.hsnSac, `${prefix}.hsnSac`);
  if (!HSN_SAC_RE.test(hsnSac)) fail(`${prefix}.hsnSac must be 4–8 digits`);

  const qty = toNumber(v.qty, `${prefix}.qty`);
  if (qty <= 0) fail(`${prefix}.qty must be greater than 0`);
  if (!hasAtMostDecimals(qty, 3)) fail(`${prefix}.qty allows at most 3 decimal places`);

  const unit = requiredText(v.unit, `${prefix}.unit`, 20);

  const unitPriceRs = toNumber(v.unitPriceRs, `${prefix}.unitPriceRs`);
  if (unitPriceRs <= 0) fail(`${prefix}.unitPriceRs must be greater than 0`);
  if (!hasAtMostDecimals(unitPriceRs, 2)) fail(`${prefix}.unitPriceRs allows at most 2 decimal places`);

  return { description, hsnSac, qty, unit, unitPriceRs };
}

export function parseManualInvoiceForm(body: unknown): IssueManualInvoiceInput {
  if (!isRecord(body)) fail("request body must be a JSON object");

  const buyer = parseBuyer(body.buyer);

  if (!Array.isArray(body.lineItems) || body.lineItems.length === 0) {
    fail("at least one line item is required");
  }
  if (body.lineItems.length > MAX_LINE_ITEMS) {
    fail(`at most ${MAX_LINE_ITEMS} line items are allowed`);
  }
  const lineItems = body.lineItems.map(parseLineItem);

  const narration = optionalText(body.narration, "narration", MAX_NARRATION_LENGTH);
  const paymentSchedule = optionalText(body.paymentSchedule, "paymentSchedule", MAX_PAYMENT_SCHEDULE_LENGTH);

  return {
    buyer,
    lineItems,
    ...(narration ? { narration } : {}),
    ...(paymentSchedule ? { paymentSchedule } : {}),
  };
}
