import { test } from "node:test";
import assert from "node:assert/strict";
import { indianFY, counterKey, formatInvoiceNumber, isInvoiceSeries, compactFY } from "./fy";

test("indianFY splits at April 1 (UTC)", () => {
  assert.equal(indianFY(new Date("2026-04-01T00:00:00Z")), "2026-27");
  assert.equal(indianFY(new Date("2026-03-31T23:59:59Z")), "2025-26");
  assert.equal(indianFY(new Date("2027-01-15T00:00:00Z")), "2026-27");
});

test("counterKey keeps bare FY for bv (backward compat) and namespaces cfo", () => {
  assert.equal(counterKey("bv", "2026-27"), "2026-27");
  assert.equal(counterKey("cfo", "2026-27"), "cfo:2026-27");
});

test("formatInvoiceNumber defaults to bv series", () => {
  assert.equal(formatInvoiceNumber("2026-27", 1), "BV/2026-27/0001");
  assert.equal(formatInvoiceNumber("2026-27", 42, "bv"), "BV/2026-27/0042");
  assert.equal(formatInvoiceNumber("2026-27", 12345), "BV/2026-27/12345");
});

test("formatInvoiceNumber cfo series matches live BV/CFO/2627/NNNN and fits 16 chars", () => {
  assert.equal(formatInvoiceNumber("2026-27", 5, "cfo"), "BV/CFO/2627/0005");
  assert.equal(formatInvoiceNumber("2026-27", 9999, "cfo").length, 16);
  assert.throws(() => formatInvoiceNumber("2026-27", 10000, "cfo"), /out of range/);
});

test("compactFY drops century and hyphen; rejects malformed FY", () => {
  assert.equal(compactFY("2026-27"), "2627");
  assert.equal(compactFY("2099-00"), "9900");
  assert.throws(() => compactFY("26-27"), /invalid FY/);
});

test("formatInvoiceNumber rejects out-of-range and non-integer sequences", () => {
  assert.throws(() => formatInvoiceNumber("2026-27", 0), /out of range/);
  assert.throws(() => formatInvoiceNumber("2026-27", 100000), /out of range/);
  assert.throws(() => formatInvoiceNumber("2026-27", 1.5, "cfo"), /out of range/);
});

test("isInvoiceSeries accepts only bv / cfo", () => {
  assert.equal(isInvoiceSeries("bv"), true);
  assert.equal(isInvoiceSeries("cfo"), true);
  assert.equal(isInvoiceSeries("BV"), false);
  assert.equal(isInvoiceSeries(undefined), false);
});
