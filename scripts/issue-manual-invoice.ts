/**
 * Issue a manual invoice — bills an external client with no app user
 * account, on the CFO & services track (BV/CFO/2627/NNNN — own counter,
 * separate from the course series), via the same tax / PDF pipeline.
 *
 * Usage (single line item via flags):
 *   npm run issue-manual-invoice -- \
 *     --buyer-name="Client Legal Name" \
 *     --buyer-gstin=<GSTIN> \
 *     --buyer-address-line1="Address line 1" \
 *     --buyer-address-line2="Address line 2" \
 *     --buyer-city=City \
 *     --buyer-state=State \
 *     --buyer-pincode=PIN \
 *     --description="Service description" \
 *     --sac=<HSN/SAC code> \
 *     --rate=<amount before GST, in rupees> \
 *     --narration="Free-text note printed under Notes" \
 *     --payment-schedule="Rs. 7,000 due 15 Nov 2026" \
 *
 * Usage (multi-line via JSON file matching IssueManualInvoiceInput):
 *   npm run issue-manual-invoice -- --file=scripts/data/some-invoice.json
 *   (invoiceDate in the JSON, if present, is an ISO date string)
 *
 * Optional single-line flags: --buyer-email --buyer-pan --buyer-country
 * --qty (default 1) --unit (default Nos)
 */
import { config } from "dotenv";
config({ path: ".env.local" });

import { readFileSync } from "fs";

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

  // Dynamic import so dotenv loads first.
  const { issueManualInvoice } = await import("../app/lib/billing/issue");
  type IssueManualInvoiceInput = Parameters<typeof issueManualInvoice>[0];

  let input: IssueManualInvoiceInput;

  if (args.file) {
    const parsed = JSON.parse(readFileSync(args.file, "utf8")) as Omit<IssueManualInvoiceInput, "invoiceDate"> & {
      invoiceDate?: string;
    };
    // JSON has no Date type — accept an ISO date string (e.g. "2026-12-09").
    input = { ...parsed, invoiceDate: parsed.invoiceDate ? new Date(parsed.invoiceDate) : undefined };
  } else {
    if (!args["buyer-name"] || !args["description"] || !args["sac"] || !args["rate"]) {
      throw new Error(
        "Missing required flags: --buyer-name --description --sac --rate " +
          "(or pass --file=<path-to-json>)"
      );
    }
    input = {
      buyer: {
        name: args["buyer-name"],
        email: args["buyer-email"],
        gstin: args["buyer-gstin"],
        pan: args["buyer-pan"],
        address: args["buyer-address-line1"]
          ? {
              line1: args["buyer-address-line1"],
              line2: args["buyer-address-line2"],
              city: args["buyer-city"] ?? "",
              state: args["buyer-state"] ?? "",
              pincode: args["buyer-pincode"] ?? "",
              country: args["buyer-country"],
            }
          : undefined,
      },
      lineItems: [
        {
          description: args["description"],
          hsnSac: args["sac"],
          qty: args["qty"] ? Number(args["qty"]) : 1,
          unit: args["unit"] ?? "Nos",
          unitPriceRs: Number(args["rate"]),
        },
      ],
      narration: args["narration"],
      paymentSchedule: args["payment-schedule"],
    };
  }

  const result = await issueManualInvoice(input);
  console.log(`✓ issued ${result.invoiceNumber} (${result.invoiceId}) total ₹${(result.totalPaise / 100).toFixed(2)}`);
  console.log(result.pdfObjectKey ? `✓ PDF → ${result.pdfObjectKey}` : "✗ PDF generation failed — rerun: npm run regenerate-invoice-pdf -- --invoice=" + result.invoiceId);
  process.exit(0);
}

main().catch((e) => {
  console.error("✗", e instanceof Error ? e.stack || e.message : e);
  process.exit(1);
});
