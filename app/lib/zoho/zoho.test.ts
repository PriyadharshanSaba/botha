import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readZohoConfig, ZohoConfigError, type ZohoConfig } from "./config";
import { createZohoBooksClient, ZohoApiError } from "./books-client";
import { totalsByMonth, dateRangeForMonths } from "./expense-totals";

const BASE_ENV = { ZOHO_CLIENT_ID: "cid", ZOHO_CLIENT_SECRET: "csecret", ZOHO_REFRESH_TOKEN: "rtok" };

describe("readZohoConfig", () => {
  it("returns null when nothing is configured", () => {
    assert.equal(readZohoConfig({}), null);
  });

  it("defaults to the India data centre and both sources", () => {
    const c = readZohoConfig(BASE_ENV)!;
    assert.equal(c.accountsBaseUrl, "https://accounts.zoho.in");
    assert.equal(c.apiBaseUrl, "https://www.zohoapis.in/books/v3");
    assert.deepEqual(c.sources, ["expenses", "bills"]);
    assert.equal(c.orgId, null);
  });

  it("honours ZOHO_DC, ZOHO_ORG_ID and ZOHO_EXPENSE_SOURCES", () => {
    const c = readZohoConfig({ ...BASE_ENV, ZOHO_DC: "com", ZOHO_ORG_ID: " 123 ", ZOHO_EXPENSE_SOURCES: "Bills" })!;
    assert.equal(c.apiBaseUrl, "https://www.zohoapis.com/books/v3");
    assert.equal(c.orgId, "123");
    assert.deepEqual(c.sources, ["bills"]);
  });

  it("rejects partial or invalid setups", () => {
    assert.throws(() => readZohoConfig({ ZOHO_CLIENT_ID: "cid" }), ZohoConfigError);
    assert.throws(() => readZohoConfig({ ...BASE_ENV, ZOHO_DC: "evil.example/x" }), ZohoConfigError);
    assert.throws(() => readZohoConfig({ ...BASE_ENV, ZOHO_EXPENSE_SOURCES: "expenses,journals" }), ZohoConfigError);
  });
});

type Call = { url: string; init?: RequestInit };

function fakeFetch(responses: ((url: URL) => { status?: number; body: unknown })[]) {
  const calls: Call[] = [];
  const fn = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push({ url: url.toString(), init });
    const next = responses.shift();
    if (!next) throw new Error(`unexpected fetch ${url}`);
    const { status = 200, body } = next(url);
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
  return { fn, calls };
}

const CONFIG: ZohoConfig = readZohoConfig(BASE_ENV)!;
const TOKEN = () => ({ body: { access_token: "atok", expires_in: 3600 } });

describe("Zoho Books client", () => {
  it("refreshes a token once, finds the default org, and follows pagination", async () => {
    const { fn, calls } = fakeFetch([
      TOKEN,
      () => ({ body: { code: 0, organizations: [{ organization_id: "o1", is_default_org: false }, { organization_id: "o2", is_default_org: true }] } }),
      (u) => {
        assert.equal(u.searchParams.get("organization_id"), "o2");
        assert.equal(u.searchParams.get("page"), "1");
        assert.equal(u.searchParams.get("date_start"), "2026-07-01");
        return { body: { code: 0, expenses: [{ id: 1 }], page_context: { has_more_page: true } } };
      },
      (u) => {
        assert.equal(u.searchParams.get("page"), "2");
        return { body: { code: 0, expenses: [{ id: 2 }], page_context: { has_more_page: false } } };
      },
    ]);
    const client = createZohoBooksClient(CONFIG, fn);
    const rows = await client.listAll("expenses", { date_start: "2026-07-01" });
    assert.deepEqual(rows, [{ id: 1 }, { id: 2 }]);
    assert.equal(calls.filter((c) => c.url.includes("/oauth/v2/token")).length, 1);
    const auth = (calls[1].init?.headers as Record<string, string>).Authorization;
    assert.equal(auth, "Zoho-oauthtoken atok");
  });

  it("surfaces token refresh failures", async () => {
    const { fn } = fakeFetch([() => ({ status: 400, body: { error: "invalid_code" } })]);
    const client = createZohoBooksClient({ ...CONFIG, orgId: "o1" }, fn);
    await assert.rejects(client.listAll("bills", {}), (e: unknown) => e instanceof ZohoApiError && /invalid_code/.test(e.message));
  });

  it("surfaces Zoho API error codes", async () => {
    const { fn } = fakeFetch([TOKEN, () => ({ status: 401, body: { code: 57, message: "You are not authorized" } })]);
    const client = createZohoBooksClient({ ...CONFIG, orgId: "o1" }, fn);
    await assert.rejects(
      client.listAll("bills", {}),
      (e: unknown) => e instanceof ZohoApiError && e.zohoCode === 57 && /not authorized/.test(e.message)
    );
  });

  it("asks for ZOHO_ORG_ID when several orgs and none is default", async () => {
    const { fn } = fakeFetch([
      TOKEN,
      () => ({ body: { code: 0, organizations: [{ organization_id: "a" }, { organization_id: "b" }] } }),
    ]);
    await assert.rejects(createZohoBooksClient(CONFIG, fn).resolveOrgId(), /ZOHO_ORG_ID/);
  });
});

describe("totalsByMonth", () => {
  const months = ["2026-11", "2026-12"];

  it("sums base-currency totals per month, skipping draft/void bills and out-of-range dates", () => {
    const r = totalsByMonth(months, [
      { source: "expenses", rec: { date: "2026-11-03", bcy_total: 1000.5, total: 12 } },
      { source: "expenses", rec: { date: "2026-11-20", total: "250" } },
      { source: "bills", rec: { date: "2026-12-01", total: 5000, status: "paid" } },
      { source: "bills", rec: { date: "2026-12-02", total: 999, status: "draft" } },
      { source: "bills", rec: { date: "2026-12-03", total: 999, status: "Void" } },
      { source: "bills", rec: { date: "2026-10-31", total: 999, status: "open" } },
      { source: "expenses", rec: { date: "bad", total: 1 } },
      { source: "expenses", rec: { date: "2026-12-05" } },
    ]);
    assert.deepEqual(r.totals, [
      { month: "2026-11", amountPaise: 125050, count: 2 },
      { month: "2026-12", amountPaise: 500000, count: 1 },
    ]);
    assert.equal(r.skipped, 2);
  });

  it("omits months with no records", () => {
    assert.deepEqual(totalsByMonth(months, []).totals, []);
  });
});

describe("dateRangeForMonths", () => {
  it("covers first day of earliest to last day of latest month", () => {
    assert.deepEqual(dateRangeForMonths(["2026-12", "2026-07", "2027-02"]), { start: "2026-07-01", end: "2027-02-28" });
    assert.deepEqual(dateRangeForMonths(["2028-02"]), { start: "2028-02-01", end: "2028-02-29" });
  });
});
