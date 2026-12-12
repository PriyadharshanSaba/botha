import { test } from "node:test";
import assert from "node:assert/strict";
import { parseManualInvoiceForm, MAX_LINE_ITEMS } from "./manual-invoice-form";
import { ManualInvoiceValidationError } from "@/app/lib/billing/issue";

const item = {
  description: "Advisory retainer — May",
  hsnSac: "998311",
  qty: 1,
  unit: "Nos",
  unitPriceRs: 25000,
};

function body(overrides: Record<string, unknown> = {}) {
  return { buyer: { name: "Acme Pvt Ltd" }, lineItems: [item], ...overrides };
}

function assertInvalid(input: unknown, pattern: RegExp) {
  assert.throws(
    () => parseManualInvoiceForm(input),
    (err: unknown) => err instanceof ManualInvoiceValidationError && pattern.test(err.message)
  );
}

test("accepts a minimal body and omits absent optional fields", () => {
  assert.deepEqual(parseManualInvoiceForm(body()), {
    buyer: { name: "Acme Pvt Ltd" },
    lineItems: [item],
  });
});

test("trims strings, normalises case and coerces numeric strings", () => {
  const parsed = parseManualInvoiceForm({
    buyer: {
      name: "  Acme Pvt Ltd ",
      email: " Accounts@Acme.IN ",
      gstin: " 29abcde1234f1z5 ",
      pan: "abcde1234f",
      address: {
        line1: " 12 MG Road ",
        line2: "  ",
        city: "Bengaluru",
        state: "Karnataka",
        pincode: " 560001 ",
        country: "",
      },
    },
    lineItems: [
      { description: " Workshop ", hsnSac: " 999293 ", qty: "2", unit: " Days ", unitPriceRs: "15000.50" },
    ],
    narration: "  Q1 engagement  ",
    paymentSchedule: "  Rs. 7,000 due 15 Nov 2026 ",
  });

  assert.deepEqual(parsed, {
    buyer: {
      name: "Acme Pvt Ltd",
      email: "accounts@acme.in",
      gstin: "29ABCDE1234F1Z5",
      pan: "ABCDE1234F",
      address: { line1: "12 MG Road", city: "Bengaluru", state: "Karnataka", pincode: "560001" },
    },
    lineItems: [{ description: "Workshop", hsnSac: "999293", qty: 2, unit: "Days", unitPriceRs: 15000.5 }],
    narration: "Q1 engagement",
    paymentSchedule: "Rs. 7,000 due 15 Nov 2026",
  });
});

test("drops blank optional buyer fields, narration, payment schedule and an all-blank address", () => {
  const parsed = parseManualInvoiceForm(
    body({
      buyer: {
        name: "Acme",
        email: "",
        gstin: "   ",
        pan: null,
        address: { line1: "", line2: "", city: "", state: "", pincode: "" },
      },
      narration: "   ",
      paymentSchedule: "  ",
    })
  );
  assert.deepEqual(parsed, { buyer: { name: "Acme" }, lineItems: [item] });
});

test("rejects non-object bodies", () => {
  assertInvalid(null, /JSON object/);
  assertInvalid([], /JSON object/);
  assertInvalid("x", /JSON object/);
});

test("requires a buyer name", () => {
  assertInvalid(body({ buyer: undefined }), /buyer is required/);
  assertInvalid(body({ buyer: { name: "   " } }), /buyer\.name is required/);
  assertInvalid(body({ buyer: { name: 42 } }), /buyer\.name must be a string/);
});

test("validates email, GSTIN and PAN formats", () => {
  assertInvalid(body({ buyer: { name: "A", email: "not-an-email" } }), /buyer\.email/);
  assertInvalid(body({ buyer: { name: "A", gstin: "29ABCDE1234F1X5" } }), /buyer\.gstin/);
  assertInvalid(body({ buyer: { name: "A", pan: "ABCD1234F" } }), /buyer\.pan/);
});

test("requires full address once any address field is given", () => {
  assertInvalid(body({ buyer: { name: "A", address: { city: "Pune" } } }), /line1 is required/);
  assertInvalid(
    body({ buyer: { name: "A", address: { line1: "1 Rd", city: "Pune", state: "MH", pincode: "41100" } } }),
    /6-digit Indian PIN/
  );
});

test("requires at least one and at most MAX_LINE_ITEMS line items", () => {
  assertInvalid(body({ lineItems: [] }), /at least one line item/);
  assertInvalid(body({ lineItems: "x" }), /at least one line item/);
  assertInvalid(body({ lineItems: Array.from({ length: MAX_LINE_ITEMS + 1 }, () => item) }), /at most/);
});

test("validates each line item field", () => {
  assertInvalid(body({ lineItems: [{ ...item, description: " " }] }), /lineItems\[0\]\.description is required/);
  assertInvalid(body({ lineItems: [{ ...item, hsnSac: "99A" }] }), /lineItems\[0\]\.hsnSac/);
  assertInvalid(body({ lineItems: [item, { ...item, qty: 0 }] }), /lineItems\[1\]\.qty must be greater than 0/);
  assertInvalid(body({ lineItems: [{ ...item, qty: "abc" }] }), /qty must be a number/);
  assertInvalid(body({ lineItems: [{ ...item, qty: 1.2345 }] }), /qty allows at most 3/);
  assertInvalid(body({ lineItems: [{ ...item, unit: "" }] }), /unit is required/);
  assertInvalid(body({ lineItems: [{ ...item, unitPriceRs: -5 }] }), /unitPriceRs must be greater than 0/);
  assertInvalid(body({ lineItems: [{ ...item, unitPriceRs: 10.555 }] }), /unitPriceRs allows at most 2/);
  assertInvalid(body({ lineItems: [{ ...item, unitPriceRs: "" }] }), /unitPriceRs is required/);
  assertInvalid(body({ lineItems: [{ ...item, unitPriceRs: Infinity }] }), /unitPriceRs must be a number/);
});

test("ignores a client-sent series — manual invoices are always the CFO & services track", () => {
  const parsed = parseManualInvoiceForm(body({ series: "bv" }));
  assert.equal("series" in parsed, false);
});

test("caps payment schedule length and requires a string", () => {
  assertInvalid(body({ paymentSchedule: "x".repeat(501) }), /paymentSchedule must be at most 500/);
  assertInvalid(body({ paymentSchedule: 7000 }), /paymentSchedule must be a string/);
});

test("caps narration length", () => {
  assertInvalid(body({ narration: "x".repeat(2001) }), /narration must be at most 2000/);
});
