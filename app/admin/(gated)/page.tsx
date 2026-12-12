import { getDashboardStats } from "@/app/lib/admin/stats";
import { getMonthlyFinance } from "@/app/lib/admin/finance";
import MonthlyFinanceTiles from "@/app/components/admin/MonthlyFinanceTiles";
import { isZohoConfigured } from "@/app/lib/admin/zoho-sync";
import DailyBarChart from "@/app/components/admin/DailyBarChart";
import { PLANS } from "@/app/lib/plans";
import "@/app/components/admin/dashboard.css";

/** Months shown here; /admin/finance has all of them. */
const DASHBOARD_MONTHS = 6;

function planName(id: string) {
  const p = PLANS.find((p) => p.id === id);
  return p?.name ?? id;
}

export default async function AdminDashboardPage() {
  const [stats, finance] = await Promise.all([getDashboardStats(), getMonthlyFinance()]);

  return (
    <main>
      <h1 className="admin-h1">Dashboard</h1>
      <p className="admin-sub">Live metrics, excluding test emails.</p>

      <MonthlyFinanceTiles
        months={finance.slice(-DASHBOARD_MONTHS)}
        zohoConnected={isZohoConfigured()}
        title="Income vs expenses"
        period={`Last ${DASHBOARD_MONTHS} months`}
        allMonthsHref="/admin/finance"
      />

      <section>
        <h2 className="admin-h2">Active plans</h2>
        {stats.planBreakdown.length === 0 ? (
          <p className="admin-plan-empty">No active plans yet</p>
        ) : (
          <ul className="admin-plan-list">
            {stats.planBreakdown.map((p) => (
              <li key={p.planId} className="admin-plan-chip">
                {planName(p.planId)}
                <span className="admin-plan-chip-count">{p.count}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="admin-charts">
        <DailyBarChart
          points={stats.paidSubsLast10Days}
          label="New paying subscribers"
          sub="Last 10 days"
        />
        <DailyBarChart
          points={stats.newSignupsLast10Days}
          label="New user signups"
          sub="Last 10 days"
        />
      </section>
    </main>
  );
}
