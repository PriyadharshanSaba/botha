"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

type SyncResponse = {
  error?: string;
  months?: { month: string }[];
  clearedMonths?: number;
  skippedRecords?: number;
};

/** "Sync from Zoho" — pulls expenses / bills into the month tiles on demand. */
export default function ZohoSyncButton({ connected }: { connected: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  async function sync() {
    setBusy(true);
    setMessage(null);
    const r = await fetch("/api/admin/zoho/sync", { method: "POST" }).catch(() => null);
    const data: SyncResponse = r ? await r.json().catch(() => ({})) : {};
    setBusy(false);
    if (!r || !r.ok) {
      setMessage({ text: data.error ?? "Zoho sync failed", error: true });
      return;
    }
    const n = data.months?.length ?? 0;
    const parts = [`Synced ${n} month${n === 1 ? "" : "s"}`];
    if (data.clearedMonths) parts.push(`cleared ${data.clearedMonths}`);
    if (data.skippedRecords) parts.push(`${data.skippedRecords} record(s) without date/amount skipped`);
    setMessage({ text: parts.join(" · "), error: false });
    router.refresh();
  }

  if (!connected) {
    return <span className="admin-zoho-status">Zoho Books not connected</span>;
  }

  return (
    <div className="admin-zoho">
      <button type="button" className="admin-btn admin-btn-outline admin-zoho-btn" onClick={sync} disabled={busy}>
        {busy ? "Syncing…" : "Sync from Zoho"}
      </button>
      {message && (
        <span className={`admin-zoho-status${message.error ? " is-error" : ""}`} role={message.error ? "alert" : "status"}>
          {message.text}
        </span>
      )}
    </div>
  );
}
