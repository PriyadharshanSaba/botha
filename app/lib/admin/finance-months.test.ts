import { test } from "node:test";
import assert from "node:assert/strict";
import {
  istMonthKey,
  lastMonthKeys,
  buildMonthlyFinance,
  monthLabel,
  parseExpenseInput,
  ExpenseInputError,
} from "./finance-months";

test("istMonthKey uses IST, not UTC", () => {
  // 2026-11-30 20:00 UTC = 2026-12-01 01:30 IST
  assert.equal(istMonthKey(new Date("2026-11-30T20:00:00Z")), "2026-12");
  assert.equal(istMonthKey(new Date("2026-11-30T18:00:00Z")), "2026-11");
});

test("lastMonthKeys returns oldest-first and crosses year boundary", () => {
  assert.deepEqual(lastMonthKeys(new Date("2027-02-10T06:00:00Z"), 6), [
    "2026-09", "2026-10", "2026-11", "2026-12", "2027-01", "2027-02",
  ]);
  assert.deepEqual(lastMonthKeys(new Date("2026-12-12T06:00:00Z"), 1), ["2026-12"]);
});

test("buildMonthlyFinance fills gaps with zero and computes net", () => {
  const out = buildMonthlyFinance(
    ["2026-10", "2026-11", "2026-12"],
    [{ month: "2026-11", invoicedPaise: 500_00, unpaidPaise: 200_00 }],
    [
      { month: "2026-11", amountPaise: 300_00, note: "rent", source: "manual" },
      { month: "2026-12", amountPaise: 100_00, note: null, source: "zoho" },
    ]
  );
  assert.deepEqual(out, [
    { month: "2026-10", incomePaise: 0, unpaidPaise: 0, expensePaise: 0, expenseNote: null, expenseRecorded: false, expenseSource: null, netPaise: 0 },
    { month: "2026-11", incomePaise: 500_00, unpaidPaise: 200_00, expensePaise: 300_00, expenseNote: "rent", expenseRecorded: true, expenseSource: "manual", netPaise: 200_00 },
    { month: "2026-12", incomePaise: 0, unpaidPaise: 0, expensePaise: 100_00, expenseNote: null, expenseRecorded: true, expenseSource: "zoho", netPaise: -100_00 },
  ]);
});

test("monthLabel formats short month + year", () => {
  assert.match(monthLabel("2026-12"), /Dec.*2026/);
});

test("parseExpenseInput accepts valid input and converts to paise", () => {
  assert.deepEqual(parseExpenseInput({ month: "2026-12", amountRs: 1234.56, note: "  salaries " }), {
    month: "2026-12",
    amountPaise: 123456,
    note: "salaries",
  });
  assert.deepEqual(parseExpenseInput({ month: "2026-01", amountRs: 0 }), {
    month: "2026-01",
    amountPaise: 0,
    note: null,
  });
});

test("parseExpenseInput rejects bad input", () => {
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
    assert.throws(() => parseExpenseInput(b), ExpenseInputError, JSON.stringify(b));
  }
});
