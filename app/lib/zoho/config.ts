/**
 * Zoho Books connection settings, read from env.
 *
 * Auth uses a Zoho "Self Client" (api-console.zoho.in): one long-lived
 * refresh token for our own organization, exchanged for short-lived access
 * tokens on demand. Required scopes: ZohoBooks.expenses.READ,
 * ZohoBooks.bills.READ, ZohoBooks.settings.READ (org lookup).
 *
 *   ZOHO_CLIENT_ID, ZOHO_CLIENT_SECRET, ZOHO_REFRESH_TOKEN — required
 *   ZOHO_ORG_ID      — optional; default organization is looked up if unset
 *   ZOHO_DC          — optional data-centre domain suffix, default "in"
 *                       (accounts.zoho.in / www.zohoapis.in)
 *   ZOHO_EXPENSE_SOURCES — optional "expenses,bills" (default both)
 */

export type ZohoExpenseSource = "expenses" | "bills";

export type ZohoConfig = {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  orgId: string | null;
  accountsBaseUrl: string;
  apiBaseUrl: string;
  sources: ZohoExpenseSource[];
};

const DC_RE = /^[a-z]{2,3}(\.[a-z]{2})?$/; // in, com, eu, com.au, jp, ...

export class ZohoConfigError extends Error {}

/** Returns null when Zoho is simply not set up; throws on a broken setup. */
export function readZohoConfig(env: Record<string, string | undefined>): ZohoConfig | null {
  const clientId = env.ZOHO_CLIENT_ID?.trim();
  const clientSecret = env.ZOHO_CLIENT_SECRET?.trim();
  const refreshToken = env.ZOHO_REFRESH_TOKEN?.trim();
  if (!clientId && !clientSecret && !refreshToken) return null;
  if (!clientId || !clientSecret || !refreshToken) {
    throw new ZohoConfigError("ZOHO_CLIENT_ID, ZOHO_CLIENT_SECRET and ZOHO_REFRESH_TOKEN must all be set");
  }

  const dc = (env.ZOHO_DC?.trim() || "in").toLowerCase();
  if (!DC_RE.test(dc)) throw new ZohoConfigError(`ZOHO_DC "${dc}" is not a Zoho data-centre suffix`);

  const sourcesRaw = env.ZOHO_EXPENSE_SOURCES?.trim() || "expenses,bills";
  const sources = [...new Set(sourcesRaw.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean))];
  for (const s of sources) {
    if (s !== "expenses" && s !== "bills") {
      throw new ZohoConfigError(`ZOHO_EXPENSE_SOURCES: unknown source "${s}" (use expenses and/or bills)`);
    }
  }
  if (sources.length === 0) throw new ZohoConfigError("ZOHO_EXPENSE_SOURCES is empty");

  return {
    clientId,
    clientSecret,
    refreshToken,
    orgId: env.ZOHO_ORG_ID?.trim() || null,
    accountsBaseUrl: `https://accounts.zoho.${dc}`,
    apiBaseUrl: `https://www.zohoapis.${dc}/books/v3`,
    sources: sources as ZohoExpenseSource[],
  };
}
