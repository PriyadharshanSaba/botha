import Link from "next/link";
import { getMonthlyFinance } from "@/app/lib/admin/finance";
import { monthLabel } from "@/app/lib/admin/finance-months";
import { isZohoConfigured } from "@/app/lib/admin/zoho-sync";
import MonthlyFinanceTiles from "@/app/components/admin/MonthlyFinanceTiles";
import "@/app/components/admin/dashboard.css";

export default async function AdminFinancePage() {
  const months = await getMonthlyFinance();

  return (
    <main>
      <Link href="/admin" className="admin-table-link">← Back to dashboard</Link>
      <h1 className="admin-h1 admin-fin-page-title">Income vs expenses</h1>
      <MonthlyFinanceTiles
        months={months}
        zohoConnected={isZohoConfigured()}
        title="All months"
        period={`${monthLabel(months[0].month)} to ${monthLabel(months[months.length - 1].month)}`}
      />
    </main>
  );
}
