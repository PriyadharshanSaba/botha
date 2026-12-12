import { test } from "node:test";
import assert from "node:assert/strict";
import {
  istMonthKey,
  monthKeysSince,
  buildMonthlyFinance,
  monthLabel,
  parseMonthAmountInput,
  MonthAmountInputError,
} from "./finance-months";

test("istMonthKey uses IST, not UTC", () => {
  // 2026-11-30 20:00 UTC = 2026-12-01 01:30 IST
  assert.equal(istMonthKey(new Date("2026-11-30T20:00:00Z")), "2026-12");
  assert.equal(istMonthKey(new Date("2026-11-30T18:00:00Z")), "2026-11");
});

test("monthKeysSince runs oldest-first to the current IST month and crosses year boundary", () => {
  assert.deepEqual(monthKeysSince("2026-09", new Date("2027-02-10T06:00:00Z")), [
    "2026-09", "2026-10", "2026-11", "2026-12", "2027-01", "2027-02",
  ]);
  assert.deepEqual(monthKeysSince("2026-12", new Date("2026-12-12T06:00:00Z")), ["2026-12"]);
  // 2026-12-31 20:00 UTC is already January in IST
  assert.deepEqual(monthKeysSince("2026-12", new Date("2026-12-31T20:00:00Z")), ["2026-12", "2027-01"]);
});

test("buildMonthlyFinance fills gaps with zero and computes net", () => {
  const out = buildMonthlyFinance(
    ["2026-10", "2026-11", "2026-12"],
    [{ month: "2026-11", invoicedPaise: 500_00, unpaidPaise: 200_00 }],
    [
      { month: "2026-11", amountPaise: 300_00, note: "rent", source: "manual" },
      { month: "2026-12", amountPaise: 100_00, note: null, source: "zoho" },
    ],
    [{ month: "2026-11", amountPaise: 50_00, note: "sponsor" }]
  );
  assert.deepEqual(out, [
    { month: "2026-10", incomePaise: 0, otherIncomePaise: 0, otherIncomeNote: null, unpaidPaise: 0, expensePaise: 0, expenseNote: null, expenseRecorded: false, expenseSource: null, netPaise: 0 },
    { month: "2026-11", incomePaise: 550_00, otherIncomePaise: 50_00, otherIncomeNote: "sponsor", unpaidPaise: 200_00, expensePaise: 300_00, expenseNote: "rent", expenseRecorded: true, expenseSource: "manual", netPaise: 250_00 },
    { month: "2026-12", incomePaise: 0, otherIncomePaise: 0, otherIncomeNote: null, unpaidPaise: 0, expensePaise: 100_00, expenseNote: null, expenseRecorded: true, expenseSource: "zoho", netPaise: -100_00 },
  ]);
});

test("monthLabel formats short month + year", () => {
  assert.match(monthLabel("2026-12"), /Dec.*2026/);
});

test("parseMonthAmountInput accepts valid input and converts to paise", () => {
  assert.deepEqual(parseMonthAmountInput({ month: "2026-12", amountRs: 1234.56, note: "  salaries " }), {
    month: "2026-12",
    amountPaise: 123456,
    note: "salaries",
  });
  assert.deepEqual(parseMonthAmountInput({ month: "2026-01", amountRs: 0 }), {
    month: "2026-01",
    amountPaise: 0,
    note: null,
  });
});

test("parseMonthAmountInput rejects bad input", () => {
  const bad: unknown[] = [
    null,
    { month: "2026-13", amountRs: 1 },
    { month: "26-12", amountRs: 1 },
    { month: "2026-12", amountRs: -1 },
    { month: "2026-12", amountRs: "100" },
    { month: "2026-12", amountRs: Number.NaN },
    { month: "2026-12", amountRs: 1e12 },
    { month: "2026-12", amountRs: 1, note: 5 },
    { month: "2026-12", amountRs: 1, note: "x".repeat(201) },
  ];
  for (const b of bad) {
    assert.throws(() => parseMonthAmountInput(b), MonthAmountInputError, JSON.stringify(b));
  }
});
