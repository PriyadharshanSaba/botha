import Link from "next/link";
import { db } from "@/app/lib/db";
import BlogRowActions from "./BlogRowActions";
import "@/app/components/admin/blogs.css";

function fmtDate(d: Date | null) {
  if (!d) return "—";
  return new Date(d).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    year: "numeric", month: "short", day: "2-digit",
    hour: "2-digit", minute: "2-digit",
  });
}

export default async function BlogsAdminPage() {
  const blogs = await db.listAllBlogs();

  return (
    <main>
      <div className="admin-blogs-header">
        <div>
          <h1 className="admin-h1">Blogs</h1>
          <p className="admin-sub">{blogs.length} article{blogs.length === 1 ? "" : "s"}</p>
        </div>
        <Link href="/admin/blogs/new" className="admin-btn">+ New blog</Link>
      </div>

      <div className="admin-table-wrap">
        <table className="admin-table admin-blogs-table">
          <thead>
            <tr>
              <th>Status</th>
              <th>Slug</th>
              <th>Title</th>
              <th>Date</th>
              <th>Updated (IST)</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {blogs.length === 0 ? (
              <tr><td colSpan={6} className="admin-table-empty"><span>No blogs yet — click <strong>+ New blog</strong> to publish your first.</span></td></tr>
            ) : (
              blogs.map((b) => (
                <tr key={b.slug}>
                  <td data-label="Status">
                    <span className={`admin-pill admin-blogs-status ${b.status === "published" ? "admin-pill-ok" : "admin-pill-warn"}`}>
                      {b.status}
                    </span>
                  </td>
                  <td data-label="Slug"><span className="mono">{b.slug}</span></td>
                  <td data-label="Title" className="admin-td-title">{b.title}</td>
                  <td data-label="Date" className="admin-blogs-date">{b.dateLabel}</td>
                  <td data-label="Updated (IST)" className="admin-blogs-date"><span className="mono">{fmtDate(b.updatedAt)}</span></td>
                  <td data-label="Actions" className="admin-blogs-actions-cell">
                    <BlogRowActions slug={b.slug} status={b.status} />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </main>
  );
}
