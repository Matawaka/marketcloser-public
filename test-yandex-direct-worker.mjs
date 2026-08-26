import assert from "node:assert/strict";
import worker from "./serverless/yandex-direct-reports-worker.mjs";

const env = { APP_ORIGIN: "https://example.test" };

const denied = await worker.fetch(new Request("https://example.test/api/yandex-direct/reports", { method: "GET" }), env);
assert.equal(denied.status, 405);

const wrongOrigin = await worker.fetch(new Request("https://example.test/api/yandex-direct/reports", {
  method: "POST",
  headers: { Origin: "https://attacker.test", Authorization: "Bearer fake-token", "Content-Type": "application/json" },
  body: "{}",
}), env);
assert.equal(wrongOrigin.status, 403);

let captured = null;
const originalFetch = globalThis.fetch;
globalThis.fetch = async (url, options) => {
  captured = { url, options };
  return new Response("Date\tImpressions\tClicks\tCost\tConversions\tConversionRate\tCostPerConversion\tAvgCpc\n2026-08-26\t10\t2\t30\t1\t50\t30\t15", { status: 200, headers: { "Content-Type": "text/tab-separated-values" } });
};

try {
  const report = {
    params: {
      SelectionCriteria: { DateFrom: "2026-08-01", DateTo: "2026-08-26" },
      FieldNames: ["Date", "Impressions", "Clicks", "Cost", "Conversions", "ConversionRate", "CostPerConversion", "AvgCpc"],
      ReportName: "test",
      ReportType: "ACCOUNT_PERFORMANCE_REPORT",
      DateRangeType: "CUSTOM_DATE",
      Format: "TSV",
      IncludeVAT: "YES",
      IncludeDiscount: "NO",
    },
  };
  const response = await worker.fetch(new Request("https://example.test/api/yandex-direct/reports", {
    method: "POST",
    headers: { Origin: env.APP_ORIGIN, Authorization: "Bearer fake-token", "Content-Type": "application/json" },
    body: JSON.stringify(report),
  }), env);
  assert.equal(response.status, 200);
  assert.equal(captured.url, "https://api.direct.yandex.com/json/v501/reports");
  assert.equal(captured.options.headers.Authorization, "Bearer fake-token");
  assert.equal(captured.options.headers.returnMoneyInMicros, "false");
  assert.equal(captured.options.headers.skipColumnHeader, "false");
} finally {
  globalThis.fetch = originalFetch;
}

console.log("yandex-direct worker tests passed");
