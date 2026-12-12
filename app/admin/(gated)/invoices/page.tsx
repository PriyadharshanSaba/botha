import { listInvoices } from "@/app/lib/admin/invoices";
import ManualInvoiceForm from "@/app/components/admin/ManualInvoiceForm";
import InvoicePaidToggle from "@/app/components/admin/InvoicePaidToggle";
import "@/app/components/admin/invoices.css";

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
        <table className="admin-table admin-invoice-table">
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
                <td data-label="Number">
                  <span className="mono admin-invoice-nowrap">{r.invoiceNumber ?? "—"}</span>
                </td>
                <td data-label="Date (IST)">
                  <span className="admin-invoice-nowrap">{fmtDate(r.invoiceDate)}</span>
                </td>
                <td className="admin-td-title">{r.buyerName}</td>
                <td data-label="GSTIN">
                  {r.buyerGstin ? <span className="mono">{r.buyerGstin}</span> : <span className="muted">—</span>}
                </td>
                <td data-label="Track">{r.buyerType === "manual" ? "CFO & services" : "Course"}</td>
                <td data-label="Paid">
                  {r.status === "issued" || r.status === "paid" ? (
                    <InvoicePaidToggle
                      invoiceId={r.id}
                      invoiceLabel={r.invoiceNumber ?? r.id}
                      paid={r.status === "paid"}
                    />
                  ) : (
                    <span className="admin-pill admin-invoice-status">{r.status}</span>
                  )}
                </td>
                <td className="right" data-label="Total">
                  <span className="mono">{rupees(r.totalPaise)}</span>
                </td>
                <td data-label="PDF">
                  {r.hasPdf ? (
                    <a
                      href={`/api/admin/invoices/${r.id}/pdf`}
                      target="_blank"
                      rel="noreferrer"
                      className="admin-table-link admin-invoice-link"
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
