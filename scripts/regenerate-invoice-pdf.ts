/**
 * Re-render an invoice's PDF (from current renderInvoiceHtml code) and
 * re-upload to R2 — run locally instead of via the deployed
 * /api/admin/regenerate-invoice-pdf endpoint, so a local-only code change
 * (not yet committed/deployed) is reflected immediately.
 *
 * Needs a real Chromium/Chrome binary locally — set PUPPETEER_EXECUTABLE_PATH,
 * e.g.:
 *   PUPPETEER_EXECUTABLE_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
 *     npm run regenerate-invoice-pdf -- --invoice=inv_xxx
 *
 * Usage:
 *   npm run regenerate-invoice-pdf -- --invoice=<inv_id or invoice_number>
 */
import { config } from "dotenv";
config({ path: ".env.local" });

function parseArgs(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const a of process.argv.slice(2)) {
    const m = a.match(/^--([^=]+)=([\s\S]*)$/);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

async function main() {
  const args = parseArgs();
  if (!args.invoice) {
    throw new Error("Usage: npm run regenerate-invoice-pdf -- --invoice=<inv_id or invoice_number>");
  }

  const { eq, or } = await import("drizzle-orm");
  const { db: drizzle } = await import("../app/lib/db/connection");
  const { invoices } = await import("../app/lib/db/schema");
  const { renderInvoiceHtml } = await import("../app/lib/billing/render/invoice-html");
  const { htmlToPdfBuffer } = await import("../app/lib/billing/render/invoice-pdf");
  const { uploadInvoicePdf } = await import("../app/lib/billing/storage");

  const rows = await drizzle
    .select()
    .from(invoices)
    .where(or(eq(invoices.id, args.invoice), eq(invoices.invoiceNumber, args.invoice)))
    .limit(1);
  const inv = rows[0];
  if (!inv) throw new Error(`invoice not found: ${args.invoice}`);
  console.log(`✓ loaded ${inv.invoiceNumber} (${inv.id})`);
  if (inv.notes?.importedPdf === true && args.force !== "yes") {
    throw new Error(
      `${inv.invoiceNumber} holds the original imported PDF; regenerating would replace it. Pass --force=yes to override.`
    );
  }

  const html = renderInvoiceHtml({
    invoiceNumber: inv.invoiceNumber,
    invoiceDate: inv.invoiceDate,
    buyerSnapshot: inv.buyerSnapshot,
    supplierSnapshot: inv.supplierSnapshot,
    lineItems: inv.lineItems,
    placeOfSupply: inv.placeOfSupply,
    taxableTotalPaise: inv.taxableTotalPaise,
    cgstPaise: inv.cgstPaise,
    sgstPaise: inv.sgstPaise,
    igstPaise: inv.igstPaise,
    totalPaise: inv.totalPaise,
    buyerType: inv.buyerType,
    narration: inv.notes?.narration ?? null,
    paymentSchedule: inv.notes?.paymentSchedule ?? null,
    razorpayOrderId: inv.razorpayOrderId,
    razorpayPaymentId: inv.razorpayPaymentId,
  });

  const pdfBuf = await htmlToPdfBuffer(html);
  const key = await uploadInvoicePdf(inv.id, pdfBuf);
  await drizzle.update(invoices).set({ pdfObjectKey: key }).where(eq(invoices.id, inv.id));

  console.log(`✓ regenerated PDF for ${inv.invoiceNumber} → ${key}`);
  process.exit(0);
}

main().catch((e) => {
  console.error("✗", e instanceof Error ? e.stack || e.message : e);
  process.exit(1);
});
