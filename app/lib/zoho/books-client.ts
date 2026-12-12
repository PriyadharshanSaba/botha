/**
 * Minimal read-only Zoho Books v3 client: OAuth refresh → access token,
 * organization lookup, and paginated list endpoints.
 *
 * `fetch` is injectable so the paging / error handling is unit-testable.
 */

import type { ZohoConfig } from "./config";

type FetchFn = typeof fetch;

export class ZohoApiError extends Error {
  constructor(message: string, readonly status: number, readonly zohoCode?: number) {
    super(message);
  }
}

const PER_PAGE = 200;
const MAX_PAGES = 50; // 10k records per sync: far beyond what this business books
const TOKEN_SKEW_MS = 60_000;

export type ZohoBooksClient = {
  resolveOrgId(): Promise<string>;
  listAll(resource: string, params: Record<string, string>): Promise<Record<string, unknown>[]>;
};

export function createZohoBooksClient(config: ZohoConfig, fetchFn: FetchFn = fetch): ZohoBooksClient {
  let token: { value: string; expiresAt: number } | null = null;
  let orgId = config.orgId;

  async function accessToken(): Promise<string> {
    if (token && token.expiresAt - TOKEN_SKEW_MS > Date.now()) return token.value;
    const body = new URLSearchParams({
      refresh_token: config.refreshToken,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      grant_type: "refresh_token",
    });
    const r = await fetchFn(`${config.accountsBaseUrl}/oauth/v2/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    const data = (await r.json().catch(() => ({}))) as {
      access_token?: unknown;
      expires_in?: unknown;
      error?: unknown;
    };
    if (!r.ok || typeof data.access_token !== "string") {
      const reason = typeof data.error === "string" ? data.error : `HTTP ${r.status}`;
      throw new ZohoApiError(`Zoho token refresh failed: ${reason}`, r.status);
    }
    const ttlSec = typeof data.expires_in === "number" ? data.expires_in : 3600;
    token = { value: data.access_token, expiresAt: Date.now() + ttlSec * 1000 };
    return token.value;
  }

  async function get(path: string, params: Record<string, string>): Promise<Record<string, unknown>> {
    const url = new URL(`${config.apiBaseUrl}/${path}`);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    const r = await fetchFn(url, {
      headers: { Authorization: `Zoho-oauthtoken ${await accessToken()}` },
    });
    const data = (await r.json().catch(() => null)) as Record<string, unknown> | null;
    if (!data) throw new ZohoApiError(`Zoho ${path}: non-JSON response (HTTP ${r.status})`, r.status);
    const code = typeof data.code === "number" ? data.code : undefined;
    if (!r.ok || code !== 0) {
      const msg = typeof data.message === "string" ? data.message : `HTTP ${r.status}`;
      throw new ZohoApiError(`Zoho ${path}: ${msg}`, r.status, code);
    }
    return data;
  }

  async function resolveOrgId(): Promise<string> {
    if (orgId) return orgId;
    const data = await get("organizations", {});
    const orgs = Array.isArray(data.organizations) ? (data.organizations as Record<string, unknown>[]) : [];
    const pick = orgs.find((o) => o.is_default_org === true) ?? (orgs.length === 1 ? orgs[0] : undefined);
    if (!pick || typeof pick.organization_id !== "string") {
      throw new ZohoApiError(
        orgs.length === 0
          ? "No Zoho Books organization on this account"
          : "Several Zoho Books organizations and none is default: set ZOHO_ORG_ID",
        200
      );
    }
    orgId = pick.organization_id;
    return orgId;
  }

  async function listAll(resource: string, params: Record<string, string>): Promise<Record<string, unknown>[]> {
    const organization_id = await resolveOrgId();
    const out: Record<string, unknown>[] = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      const data = await get(resource, {
        ...params,
        organization_id,
        page: String(page),
        per_page: String(PER_PAGE),
      });
      const rows = data[resource];
      if (!Array.isArray(rows)) throw new ZohoApiError(`Zoho ${resource}: response has no "${resource}" list`, 200);
      out.push(...(rows as Record<string, unknown>[]));
      const ctx = data.page_context as { has_more_page?: unknown } | undefined;
      if (ctx?.has_more_page !== true) return out;
    }
    throw new ZohoApiError(`Zoho ${resource}: more than ${MAX_PAGES} pages, refusing to continue`, 200);
  }

  return { resolveOrgId, listAll };
}
