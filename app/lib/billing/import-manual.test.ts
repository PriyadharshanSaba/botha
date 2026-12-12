import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { prepareImportedManualInvoice, type ImportManualInvoiceInput } from "./import-manual";
import { ManualInvoiceValidationError } from "./manual-invoice";

function input(over: Partial<ImportManualInvoiceInput> = {}): ImportManualInvoiceInput {
  return {
    invoiceNumber: "BV/CFO/2627/0002",
    invoiceDate: new Date("2026-07-31T12:00:00+05:30"),
    buyer: {
      name: "Acme Pvt. Ltd.",
      gstin: "29AAJCT7902J1ZU",
      address: { line1: "1 Main Rd", city: "Bengaluru", state: "Karnataka", pincode: "560079" },
    },
    lineItems: [{ description: "CFO Advisory — July 2026", hsnSac: "998311", qty: 1, unit: "Nos", unitPriceRs: 20000 }],
    paymentSchedule: "Rs. 23,600 due 15 Aug 2026",
    stated: { taxablePaise: 2_000_000, cgstPaise: 180_000, sgstPaise: 180_000, igstPaise: 0, totalPaise: 2_360_000 },
    ...over,
  };
}

describe("prepareImportedManualInvoice", () => {
  it("builds an intra-state CFO invoice whose totals match the printed ones", () => {
    const p = prepareImportedManualInvoice(input());
    assert.equal(p.invoiceNumber, "BV/CFO/2627/0002");
    assert.equal(p.seq, 2);
    assert.equal(p.fy, "2026-27");
    assert.equal(p.tax.totalPaise, 2_360_000);
    assert.equal(p.tax.placeOfSupply, "29");
    assert.deepEqual(p.notes, { series: "cfo", importedPdf: true, paymentSchedule: "Rs. 23,600 due 15 Aug 2026" });
    assert.equal(p.buyer.pan, "AAJCT7902J");
  });

  it("accepts the early BV/CFO/2026-27/NNNN format", () => {
    assert.equal(prepareImportedManualInvoice(input({ invoiceNumber: "BV/CFO/2026-27/0001" })).seq, 1);
  });

  it("rejects totals that differ from the computed tax", () => {
    assert.throws(
      () => prepareImportedManualInvoice(input({ stated: { ...input().stated, totalPaise: 2_360_100 } })),
      (e: unknown) => e instanceof ManualInvoiceValidationError && /totalPaise/.test(e.message)
    );
  });

  it("rejects non-CFO numbers and numbers from another FY", () => {
    for (const invoiceNumber of ["BV/2026-27/0001", "BV/CFO/2526/0002", "BV/CFO/2025-26/0002", "BV/CFO/2627/0000", "BV/CFO/2627/2"]) {
      assert.throws(() => prepareImportedManualInvoice(input({ invoiceNumber })), ManualInvoiceValidationError, invoiceNumber);
    }
  });
});
