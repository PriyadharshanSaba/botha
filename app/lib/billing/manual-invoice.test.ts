import { test } from "node:test";
import assert from "node:assert/strict";
import {
  validateManualInvoiceInput,
  buildManualLineItems,
  ManualInvoiceValidationError,
  type IssueManualInvoiceInput,
} from "./manual-invoice";
import { buildManualBuyerSnapshot } from "./snapshot";
import { computeInvoiceTax } from "./tax";
import { CURRENT_SUPPLIER } from "./supplier";

const NOW = new Date("2026-12-09T10:00:00Z");

function baseInput(): IssueManualInvoiceInput {
  return {
    buyer: {
      name: "  Acme Advisors Pvt Ltd ",
      gstin: "29aaacb1234c1z5",
      address: { line1: "1 MG Road", city: "Bengaluru", state: "Karnataka", pincode: "560001" },
    },
    lineItems: [{ description: "Virtual CFO retainer", hsnSac: "998222", qty: 1, unit: "Nos", unitPriceRs: 50000 }],
  };
}

function assertInvalid(input: IssueManualInvoiceInput, pattern: RegExp) {
  assert.throws(
    () => validateManualInvoiceInput(input, NOW),
    (err: unknown) => err instanceof ManualInvoiceValidationError && pattern.test(err.message)
  );
}

/* ─── validation ──────────────────────────────────────────────────────── */

test("valid input is normalised with defaults", () => {
  const v = validateManualInvoiceInput(baseInput(), NOW);
  assert.equal(v.buyer.name, "Acme Advisors Pvt Ltd");
  assert.equal(v.buyer.gstin, "29AAACB1234C1Z5");
  assert.equal(v.buyer.address?.country, "India");
  assert.equal(v.invoiceDate, NOW);
  assert.equal(v.narration, undefined);
  assert.equal(v.paymentSchedule, undefined);
});

test("rejects empty buyer name", () => {
  const i = baseInput();
  i.buyer.name = "   ";
  assertInvalid(i, /buyer\.name is required/);
});

test("rejects zero line items", () => {
  const i = baseInput();
  i.lineItems = [];
  assertInvalid(i, /at least one line item/);
});

test("rejects qty <= 0 and non-finite numbers", () => {
  for (const qty of [0, -1, NaN, Infinity]) {
    const i = baseInput();
    i.lineItems[0].qty = qty;
    assertInvalid(i, /qty must be/);
  }
});

test("rejects negative, non-finite or sub-paisa prices", () => {
  const neg = baseInput();
  neg.lineItems[0].unitPriceRs = -1;
  assertInvalid(neg, /unitPriceRs must be ≥ 0/);

  const nan = baseInput();
  nan.lineItems[0].unitPriceRs = NaN;
  assertInvalid(nan, /unitPriceRs must be a finite number/);

  const frac = baseInput();
  frac.lineItems[0].unitPriceRs = 10.005;
  assertInvalid(frac, /at most 2 decimal places/);
});

test("rejects malformed GSTIN, unknown GSTIN state, mismatched PAN", () => {
  const bad = baseInput();
  bad.buyer.gstin = "29ABC";
  assertInvalid(bad, /not a valid 15-character GSTIN/);

  const state = baseInput();
  state.buyer.gstin = "99AAACB1234C1Z5";
  assertInvalid(state, /not a recognised GST state code/);

  const pan = baseInput();
  pan.buyer.pan = "ZZZZZ9999Z";
  assertInvalid(pan, /does not match/);
});

test("rejects bad HSN/SAC, pincode, email", () => {
  const sac = baseInput();
  sac.lineItems[0].hsnSac = "99A";
  assertInvalid(sac, /HSN\/SAC/);

  const pin = baseInput();
  pin.buyer.address!.pincode = "5600";
  assertInvalid(pin, /6-digit Indian PIN/);

  const email = baseInput();
  email.buyer.email = "not-an-email";
  assertInvalid(email, /valid email/);
});

test("requires a GSTIN or address, and a recognised state without GSTIN", () => {
  const none = baseInput();
  delete none.buyer.gstin;
  delete none.buyer.address;
  assertInvalid(none, /GSTIN or an address/);

  const state = baseInput();
  delete state.buyer.gstin;
  state.buyer.address!.state = "Atlantis";
  assertInvalid(state, /not a recognised Indian state/);
});

test("rejects non-India buyer address", () => {
  const i = baseInput();
  i.buyer.address!.country = "Singapore";
  assertInvalid(i, /Indian buyers only/);
});

test("rejects invalid invoiceDate", () => {
  const i = baseInput();
  i.invoiceDate = new Date("nope");
  assertInvalid(i, /invoiceDate/);
});

/* ─── buyer snapshot / state code ─────────────────────────────────────── */

test("state code comes from GSTIN prefix over address state", () => {
  const i = baseInput();
  i.buyer.gstin = "27AAACB1234C1Z5";        // Maharashtra GSTIN, Karnataka address
  const snap = buildManualBuyerSnapshot(validateManualInvoiceInput(i, NOW).buyer);
  assert.equal(snap.stateCode, "27");
  assert.equal(snap.pan, "AAACB1234C");
});

test("state code falls back to address state name (case-insensitive)", () => {
  const i = baseInput();
  delete i.buyer.gstin;
  i.buyer.address!.state = "tamil nadu";
  const snap = buildManualBuyerSnapshot(validateManualInvoiceInput(i, NOW).buyer);
  assert.equal(snap.stateCode, "33");
  assert.equal(snap.gstin, undefined);
});

/* ─── line-item + tax math ────────────────────────────────────────────── */

test("line items are summed in integer paise", () => {
  const { lineItems, taxablePaise } = buildManualLineItems([
    { description: "A", hsnSac: "998222", qty: 3, unit: "Hrs", unitPriceRs: 333.33 },
    { description: "B", hsnSac: "998222", qty: 1.5, unit: "Hrs", unitPriceRs: 0.01 },
    { description: "C", hsnSac: "998222", qty: 1, unit: "Nos", unitPriceRs: 0.1 },
  ]);
  assert.equal(lineItems[0].taxableRs, 999.99);
  assert.equal(lineItems[1].taxableRs, 0.02);           // round(1.5 × 1 paise) = 2
  assert.equal(lineItems[2].taxableRs, 0.1);
  assert.equal(taxablePaise, 99999 + 2 + 10);
  assert.ok(Number.isInteger(taxablePaise));
});

test("zero taxable total is rejected", () => {
  assert.throws(
    () => buildManualLineItems([{ description: "Free", hsnSac: "998222", qty: 1, unit: "Nos", unitPriceRs: 0 }]),
    ManualInvoiceValidationError
  );
});

test("int32 overflow of the total is rejected", () => {
  assert.throws(
    () => buildManualLineItems([{ description: "Huge", hsnSac: "998222", qty: 1000, unit: "Nos", unitPriceRs: 20_000_000 }]),
    /too large/
  );
});

test("intra-state manual invoice splits CGST/SGST exactly", () => {
  const { taxablePaise } = buildManualLineItems([
    { description: "Fee", hsnSac: "998222", qty: 1, unit: "Nos", unitPriceRs: 1000.01 },
  ]);
  const tax = computeInvoiceTax(taxablePaise, "29", CURRENT_SUPPLIER);
  assert.equal(tax.taxableTotalPaise, 100001);
  assert.equal(tax.cgstPaise + tax.sgstPaise, Math.round(100001 * 0.18));
  assert.equal(tax.igstPaise, 0);
  assert.equal(tax.totalPaise, tax.taxableTotalPaise + tax.cgstPaise + tax.sgstPaise);
});

test("inter-state manual invoice charges IGST with buyer place of supply", () => {
  const tax = computeInvoiceTax(5_000_000, "27", CURRENT_SUPPLIER);
  assert.equal(tax.igstPaise, 900_000);
  assert.equal(tax.cgstPaise, 0);
  assert.equal(tax.placeOfSupply, "27");
  assert.equal(tax.totalPaise, 5_900_000);
});

test("payment schedule is trimmed, optional and capped at 500 chars", () => {
  const ok = validateManualInvoiceInput({ ...baseInput(), paymentSchedule: "  Rs. 7,000 due 15 Nov 2026 " }, NOW);
  assert.equal(ok.paymentSchedule, "Rs. 7,000 due 15 Nov 2026");
  assert.equal(validateManualInvoiceInput({ ...baseInput(), paymentSchedule: "   " }, NOW).paymentSchedule, undefined);
  assertInvalid({ ...baseInput(), paymentSchedule: "x".repeat(501) }, /paymentSchedule must be at most 500/);
});
