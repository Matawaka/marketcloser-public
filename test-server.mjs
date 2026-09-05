import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { createMarketCloserServer } from "./server.mjs";

async function start(options) {
  const server = createMarketCloserServer(options);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address();
  return { server, base: `http://127.0.0.1:${port}` };
}

const disabled = await start({ appOrigin: "https://example.test", directEnabled: false });
try {
  const home = await fetch(`${disabled.base}/`);
  assert.equal(home.status, 200);
  assert.match(home.headers.get("content-security-policy"), /connect-src 'self'/);
  const html = await home.text();
  const assets = [...html.matchAll(/<(?:script|link)\b[^>]*?(?:src|href)="([^"]+)"/g)]
    .map((match) => match[1]).filter((url) => !/^https?:/.test(url));
  // Exercise the actual shell manifest: one missing file prevents offline installation.
  const shellPaths = [];
  const workerContext = { self: { addEventListener() {} }, paths: shellPaths };
  vm.runInNewContext(`${await readFile(new URL("./sw.js", import.meta.url), "utf8")}\npaths.push(...SHELL);`, workerContext);
  for (const asset of new Set([...assets, ...shellPaths])) {
    const response = await fetch(new URL(asset, `${disabled.base}/`));
    assert.equal(response.status, 200, `PWA asset must be served: ${asset}`);
  }
  assert.equal((await fetch(`${disabled.base}/server.mjs`)).status, 404);
  const health = await fetch(`${disabled.base}/healthz`);
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), {
    status: "ok",
    appVersion: "0.6.1",
    projectCoreVersion: "1.1.0",
    projectCoreDigest: "b99b145b22eca75dc7d8079d53c7cfe9e7e1c6f6eb4165fc5b93976dff35d418",
    storage: "none",
    directProxy: "disabled",
  });
  assert.equal((await fetch(`${disabled.base}/api/yandex-direct/reports`, { method: "POST" })).status, 503);
} finally {
  disabled.server.close();
  await once(disabled.server, "close");
}

let capturedAuthorization = null;
const enabled = await start({
  appOrigin: "https://example.test",
  directEnabled: true,
  upstreamFetch: async (_url, options) => {
    capturedAuthorization = options.headers.Authorization;
    return new Response("Date\tImpressions\tClicks\tCost\tConversions\tConversionRate\tCostPerConversion\tAvgCpc\n2026-08-26\t10\t2\t30\t1\t50\t30\t15", {
      status: 200,
      headers: { "Content-Type": "text/tab-separated-values" },
    });
  },
});
try {
  const wrongOrigin = await fetch(`${enabled.base}/api/yandex-direct/reports`, {
    method: "POST",
    headers: { Origin: "https://attacker.test", Authorization: "Bearer fake-token", "Content-Type": "application/json" },
    body: "{}",
  });
  assert.equal(wrongOrigin.status, 403);

  const report = {
    params: {
      SelectionCriteria: { DateFrom: "2026-08-01", DateTo: "2026-08-26" },
      FieldNames: ["Date", "Impressions", "Clicks", "Cost", "Conversions", "ConversionRate", "CostPerConversion", "AvgCpc"],
      ReportName: "test",
      ReportType: "ACCOUNT_PERFORMANCE_REPORT",
      DateRangeType: "CUSTOM_DATE",
      Format: "TSV",
      IncludeVAT: "YES",
      IncludeDiscount: "NO"
    }
  };
  const ok = await fetch(`${enabled.base}/api/yandex-direct/reports`, {
    method: "POST",
    headers: { Origin: "https://example.test", Authorization: "Bearer fake-token", "Content-Type": "application/json" },
    body: JSON.stringify(report),
  });
  assert.equal(ok.status, 200);
  assert.equal(capturedAuthorization, "Bearer fake-token");
  assert.match(await ok.text(), /2026-08-26/);
} finally {
  enabled.server.close();
  await once(enabled.server, "close");
}

console.log("stateless server tests passed");
