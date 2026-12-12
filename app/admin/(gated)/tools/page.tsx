import { getAllUserEmailsForCsv } from "@/app/lib/admin/tools";

export default async function AdminToolsPage() {
  const emails = await getAllUserEmailsForCsv();

  return (
    <main>
      <h1 className="admin-h1">Tools</h1>
      <p className="admin-sub">Internal admin utilities.</p>

      <section className="admin-card">
        <h2 className="admin-h2">User emails — weekly insights export</h2>
        <div className="admin-form">
          <p className="muted">Downloads a CSV of every email.</p>
          <div className="admin-btn-row">
            <a
              href="/api/admin/tools/emails-csv"
              className="admin-btn"
              download
            >
              Download CSV ({emails.length} emails)
            </a>
          </div>
          <p className="admin-field-hint">
            Filename: <span className="mono">bodha-emails-YYYY-MM-DD.csv</span>
          </p>
        </div>
      </section>
    </main>
  );
}
