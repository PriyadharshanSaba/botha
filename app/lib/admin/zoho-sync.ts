/**
 * "Sync from Zoho" — pull expenses / bills from Zoho Books for the
 * dashboard's months and store them as expense items (source='zoho').
 *
 * Months with no Zoho records keep whatever an admin typed in; a month that
 * was synced earlier but now has no Zoho records is cleared.
 */

import { readZohoConfig, type ZohoConfig } from "@/app/lib/zoho/config";
import { createZohoBooksClient } from "@/app/lib/zoho/books-client";
import { totalsByMonth, dateRangeForMonths } from "@/app/lib/zoho/expense-totals";
import { monthKeysSince } from "./finance-months";
import { FINANCE_FIRST_MONTH, replaceWithZohoItems } from "./finance";

export type ZohoSyncResult = {
  months: { month: string; amountPaise: number; count: number }[];
  clearedMonths: number;
  skippedRecords: number;
  sources: ZohoConfig["sources"];
};

export function isZohoConfigured(): boolean {
  try {
    return readZohoConfig(process.env) !== null;
  } catch {
    return true; // set up but broken: let the sync report the error
  }
}

export async function syncZohoExpenses(syncedBy: string, now: Date = new Date()): Promise<ZohoSyncResult | null> {
  const config = readZohoConfig(process.env);
  if (!config) return null;

  const months = monthKeysSince(FINANCE_FIRST_MONTH, now);
  const { start, end } = dateRangeForMonths(months);
  const client = createZohoBooksClient(config);

  const records = [];
  for (const source of config.sources) {
    const rows = await client.listAll(source, { date_start: start, date_end: end });
    for (const rec of rows) records.push({ source, rec });
  }

  const { totals, items, skipped } = totalsByMonth(months, records);
  const clearedMonths = await replaceWithZohoItems(months, items, syncedBy);

  return { months: totals, clearedMonths, skippedRecords: skipped, sources: config.sources };
}
