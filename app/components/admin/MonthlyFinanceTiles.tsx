"use client";
import { useState } from "react";
import Link from "next/link";
import { monthLabel, type MonthFinanceDetail } from "@/app/lib/admin/finance-months";
import ExpensesDialog from "./ExpensesDialog";
import OtherIncomeEditor from "./OtherIncomeEditor";
import ZohoSyncButton from "./ZohoSyncButton";
import { rupees, signedRupees } from "./finance-format";

export default function MonthlyFinanceTiles({
  months,
  zohoConnected,
  title,
  period,
  allMonthsHref,
}: {
  months: MonthFinanceDetail[];
  zohoConnected: boolean;
  title: string;
  /** Which months these are, e.g. "Last 6 months". */
  period: string;
  /** Link to the page with every month, when this is only some of them. */
  allMonthsHref?: string;
}) {
  const [editing, setEditing] = useState<string | null>(null); // month whose other income is being edited
  const [openMonth, setOpenMonth] = useState<string | null>(null); // month whose expenses popup is open
  const open = months.find((m) => m.month === openMonth);

  // Net is only meaningful for months whose expenses are known — a month
  // without expenses must not count as pure profit.
  const recorded = months.filter((m) => m.expenseRecorded);
  const income = months.reduce((s, m) => s + m.incomePaise, 0);
  const expense = recorded.reduce((s, m) => s + m.expensePaise, 0);
  const net = recorded.reduce((s, m) => s + m.netPaise, 0);
  const missing = months.length - recorded.length;

  return (
    <section className="admin-fin" aria-labelledby="admin-fin-title">
      <div className="admin-fin-head">
        <div>
          <h2 id="admin-fin-title" className="admin-h2">{title}</h2>
          <p className="admin-fin-sub">
            {period} · income excludes GST · expenses from Zoho Books or entered manually
          </p>
        </div>
        <div className="admin-fin-tools">
          <ZohoSyncButton connected={zohoConnected} />
          {allMonthsHref && (
            <Link href={allMonthsHref} className="admin-btn admin-btn-sm admin-btn-outline">
              View all months
            </Link>
          )}
        </div>
      </div>

      <div className="admin-fin-total">
        <dl className="admin-fin-summary">
          <div>
            <dt>Income</dt>
            <dd>{rupees(income)}</dd>
          </div>
          <div>
            <dt>Expenses</dt>
            <dd>{recorded.length ? rupees(expense) : "—"}</dd>
          </div>
          <div className={recorded.length ? (net >= 0 ? "is-up" : "is-down") : undefined}>
            <dt>Net</dt>
            <dd>{recorded.length ? signedRupees(net) : "—"}</dd>
          </div>
        </dl>
        {missing > 0 && (
          <p className="admin-fin-summary-hint">
            {recorded.length === 0
              ? "Add expenses to see net"
              : `Expenses & net cover only ${recorded.map((m) => monthLabel(m.month).split(" ")[0]).join(", ")}`}
          </p>
        )}
      </div>

      <div className="admin-fin-grid">
        {months.map((m) => {
          const status = !m.expenseRecorded ? "pending" : m.netPaise >= 0 ? "up" : "down";
          const label = monthLabel(m.month);
          return (
            <article key={m.month} className={`admin-fin-card is-${status}`} aria-label={label}>
              <header className="admin-fin-month">
                <span>{label}</span>
                {m.expenseSource && (
                  <span className="admin-pill">{m.expenseSource === "zoho" ? "Zoho" : "Manual"}</span>
                )}
              </header>

              {editing === m.month ? (
                <OtherIncomeEditor m={m} onDone={() => setEditing(null)} />
              ) : (
                <>
                  <dl className="admin-fin-rows">
                    <div>
                      <dt>Income</dt>
                      <dd>
                        <button
                          type="button"
                          className="admin-fin-value-btn"
                          onClick={() => setEditing(m.month)}
                          title="Click to add or edit income without an invoice"
                          aria-label={`Edit other income for ${label}`}
                        >
                          {rupees(m.incomePaise)}
                        </button>
                      </dd>
                    </div>
                    {m.otherIncomePaise > 0 && (
                      <div title={m.otherIncomeNote ?? undefined}>
                        <dt>incl. other income</dt>
                        <dd>{rupees(m.otherIncomePaise)}</dd>
                      </div>
                    )}
                    {m.unpaidPaise > 0 && (
                      <div className="admin-fin-unpaid">
                        <dt>Unpaid</dt>
                        <dd>{rupees(m.unpaidPaise)}</dd>
                      </div>
                    )}
                    <div>
                      <dt>Expenses</dt>
                      <dd>
                        {m.expenseRecorded ? (
                          <button
                            type="button"
                            className="admin-fin-value-btn"
                            onClick={() => setOpenMonth(m.month)}
                            title="See what makes this up"
                            aria-label={`${label} expenses, ${rupees(m.expensePaise)}: see breakdown`}
                            aria-haspopup="dialog"
                          >
                            {rupees(m.expensePaise)}
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="admin-btn admin-btn-outline admin-btn-sm"
                            onClick={() => setOpenMonth(m.month)}
                            aria-label={`Add expenses for ${label}`}
                            aria-haspopup="dialog"
                          >
                            + Add
                          </button>
                        )}
                      </dd>
                    </div>
                  </dl>

                  <div className="admin-fin-net">
                    {m.expenseRecorded ? (
                      <>
                        <BreakEvenBar incomePaise={m.incomePaise} expensePaise={m.expensePaise} />
                        <div className="admin-fin-net-row">
                          <span className={`admin-pill ${status === "up" ? "admin-pill-ok" : "admin-pill-err"}`}>
                            {status === "up" ? "Profit" : "Loss"}
                          </span>
                          <span className="admin-fin-net-value">{signedRupees(m.netPaise)}</span>
                        </div>
                      </>
                    ) : (
                      <span className="admin-fin-net-pending">Add expenses to see net</span>
                    )}
                  </div>
                </>
              )}
            </article>
          );
        })}
      </div>

      {open && <ExpensesDialog key={open.month} m={open} onClose={() => setOpenMonth(null)} />}
    </section>
  );
}

/** Expenses as a share of income: full bar = break-even, red overflow = loss. */
function BreakEvenBar({ incomePaise, expensePaise }: { incomePaise: number; expensePaise: number }) {
  const ratio = incomePaise > 0 ? expensePaise / incomePaise : expensePaise > 0 ? Infinity : 0;
  const pct = Math.min(100, Math.round(ratio * 100));
  const over = ratio > 1;
  const text = Number.isFinite(ratio) ? `${Math.round(ratio * 100)}% of income spent` : "No income this month";
  return (
    <div className="admin-fin-bar" title={text}>
      <div
        className={`admin-fin-bar-fill${over ? " is-over" : ""}`}
        style={{ width: `${pct}%` }}
        role="meter"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-label={text}
      />
    </div>
  );
}
