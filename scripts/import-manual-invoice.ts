/**
 * Import a CFO & services invoice issued outside the app (number + PDF
 * already exist) into the invoices ledger, storing the original PDF in R2.
 * Uses no counter number. Status starts 'issued' (unpaid) — tick it paid in
 * /admin/invoices once the client pays.
 *
 * Usage:
 *   npm run import-manual-invoice -- --file=<invoice.json> --pdf=<original.pdf> [--apply]
 *
 * Without --apply it only validates (totals vs our tax engine, number format,
 * FY) and prints what it would write.
 *
 * invoice.json = ImportManualInvoiceInput with invoiceDate as an ISO string:
 *   {
 *     "invoiceNumber": "BV/CFO/2627/0002",
 *     "invoiceDate": "2026-07-31T12:00:00+05:30",
 *     "buyer": { "name": "...", "gstin": "...", "address": { ... } },
 *     "lineItems": [{ "description": "...", "hsnSac": "998311", "qty": 1, "unit": "Nos", "unitPriceRs": 20000 }],
 *     "paymentSchedule": "Rs. 23,600 due 15 Aug 2026",
 *     "stated": { "taxablePaise": 2000000, "cgstPaise": 180000, "sgstPaise": 180000, "igstPaise": 0, "totalPaise": 2360000 }
 *   }
 */
import { config } from "dotenv";
config({ path: ".env.local" });

import { readFileSync } from "fs";

function parseArgs(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const a of process.argv.slice(2)) {
    const m = a.match(/^--([^=]+)(?:=([\s\S]*))?$/);
    if (m) out[m[1]] = m[2] ?? "true";
  }
  return out;
}

async function main() {
  const args = parseArgs();
  if (!args.file || !args.pdf) {
    throw new Error("Usage: npm run import-manual-invoice -- --file=<invoice.json> --pdf=<original.pdf> [--apply]");
  }

  // Dynamic import so dotenv loads first.
  const { prepareImportedManualInvoice, importManualInvoice } = await import("../app/lib/billing/import-manual");
  type Input = Parameters<typeof importManualInvoice>[0];

  const raw = JSON.parse(readFileSync(args.file, "utf8")) as Omit<Input, "invoiceDate"> & { invoiceDate: string };
  const input: Input = { ...raw, invoiceDate: new Date(raw.invoiceDate) };
  const pdf = readFileSync(args.pdf);

  const p = prepareImportedManualInvoice(input);
  console.log(
    `✓ ${p.invoiceNumber} · ${p.buyer.name} · dated ${p.invoiceDate.toISOString()} · ` +
      `taxable ₹${p.tax.taxableTotalPaise / 100} · total ₹${p.tax.totalPaise / 100} · PDF ${pdf.length} bytes`
  );

  if (args.apply !== "true") {
    console.log("  dry run — pass --apply to write");
    process.exit(0);
  }

  const result = await importManualInvoice(input, pdf);
  console.log(`✓ imported ${result.invoiceNumber} → ${result.invoiceId} (${result.pdfObjectKey})`);
  process.exit(0);
}

main().catch((e) => {
  console.error("✗", e instanceof Error ? e.message : e);
  process.exit(1);
});
