import { test } from "node:test";
import assert from "node:assert/strict";
import { renderInvoiceHtml, type RenderableInvoice } from "./render/invoice-html";
import { cloneSupplier, SUPPLIER_BANK } from "./supplier";

function manualInvoice(overrides: Partial<RenderableInvoice> = {}): RenderableInvoice {
  return {
    invoiceNumber: "BV/CFO/2627/0005",
    invoiceDate: new Date("2026-12-09T00:00:00Z"),
    buyerSnapshot: {
      name: "Acme Advisors Pvt Ltd",
      gstin: "29AAACB1234C1Z5",
      stateCode: "29",
      address: { line1: "12 MG Road", city: "Bengaluru", state: "Karnataka", pincode: "560001", country: "India" },
    },
    supplierSnapshot: cloneSupplier(),
    lineItems: [
      { description: "Virtual CFO retainer", hsnSac: "998312", qty: 1, unit: "Nos", unitPriceRs: 5932.2, taxableRs: 5932.2 },
    ],
    placeOfSupply: "29",
    taxableTotalPaise: 593220,
    cgstPaise: 53390,
    sgstPaise: 53390,
    igstPaise: 0,
    totalPaise: 700000,
    razorpayOrderId: null,
    razorpayPaymentId: null,
    buyerType: "manual",
    ...overrides,
  };
}

test("manual invoice always shows bank-transfer Payment Details", () => {
  const html = renderInvoiceHtml(manualInvoice());
  assert.match(html, /Payment Details/);
  assert.match(html, /Bank Transfer \(NEFT\/RTGS\/IMPS\)/);
  assert.ok(html.includes(SUPPLIER_BANK.accountNumber));
  assert.ok(html.includes(SUPPLIER_BANK.ifsc));
  assert.ok(html.includes("Axis Bank, Vidyaranyapura, Bangalore"));
  assert.match(html, /Not applicable — GST payable by supplier/);
  assert.doesNotMatch(html, /Razorpay/);
  assert.doesNotMatch(html, /Payment Schedule/);
});

test("manual invoice prints an escaped payment schedule when given", () => {
  const html = renderInvoiceHtml(manualInvoice({ paymentSchedule: "Rs. 7,000 due 15 Nov <b>2026</b>" }));
  assert.match(html, /Payment Schedule/);
  assert.ok(html.includes("Rs. 7,000 due 15 Nov &lt;b&gt;2026&lt;/b&gt;"));
});

test("manual invoice snapshotted before bank details falls back to current account", () => {
  const legacySupplier = cloneSupplier();
  delete legacySupplier.bank;
  const html = renderInvoiceHtml(manualInvoice({ supplierSnapshot: legacySupplier }));
  assert.ok(html.includes(SUPPLIER_BANK.accountNumber));
});

test("course (subscriber) invoice keeps Razorpay payment details, no bank account", () => {
  const html = renderInvoiceHtml(
    manualInvoice({
      invoiceNumber: "BV/2026-27/0020",
      buyerType: "subscriber",
      razorpayOrderId: "order_ABC123",
      razorpayPaymentId: "pay_XYZ789",
    })
  );
  assert.match(html, /Online \(Razorpay\)/);
  assert.doesNotMatch(html, new RegExp(SUPPLIER_BANK.accountNumber));
});
