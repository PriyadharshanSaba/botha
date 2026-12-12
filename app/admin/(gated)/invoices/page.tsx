import { listInvoices } from "@/app/lib/admin/invoices";
import ManualInvoiceForm from "@/app/components/admin/ManualInvoiceForm";
import InvoicePaidToggle from "@/app/components/admin/InvoicePaidToggle";

function rupees(paise: number) {
  return (paise / 100).toLocaleString("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "short",
    day: "2-digit",
  });
}

export default async function InvoicesPage() {
  const rows = await listInvoices({ limit: 100 });

  return (
    <main>
      <h1 className="admin-h1">Invoices</h1>
      <p className="admin-sub">Issue CFO &amp; services invoices (BV/CFO/…) · latest {rows.length} issued invoices below.</p>

      <ManualInvoiceForm />

      <h2 className="admin-h2">Recent invoices</h2>
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Number</th>
              <th>Date (IST)</th>
              <th>Buyer</th>
              <th>GSTIN</th>
              <th>Track</th>
              <th>Paid</th>
              <th className="right">Total</th>
              <th>PDF</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="mono">{r.invoiceNumber ?? "—"}</td>
                <td>{fmtDate(r.invoiceDate)}</td>
                <td>{r.buyerName}</td>
                <td className="mono">{r.buyerGstin ?? <span className="muted">—</span>}</td>
                <td>{r.buyerType === "manual" ? "CFO & services" : "Course"}</td>
                <td>
                  {r.status === "issued" || r.status === "paid" ? (
                    <InvoicePaidToggle
                      invoiceId={r.id}
                      invoiceLabel={r.invoiceNumber ?? r.id}
                      paid={r.status === "paid"}
                    />
                  ) : (
                    r.status
                  )}
                </td>
                <td className="right mono">{rupees(r.totalPaise)}</td>
                <td>
                  {r.hasPdf ? (
                    <a
                      href={`/api/admin/invoices/${r.id}/pdf`}
                      target="_blank"
                      rel="noreferrer"
                      className="admin-table-link"
                      aria-label={`Download PDF for ${r.invoiceNumber ?? r.id}`}
                    >
                      Download
                    </a>
                  ) : (
                    <span className="muted">—</span>
                  )}
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={8} className="admin-table-empty">
                  No invoices yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </main>
  );
}
