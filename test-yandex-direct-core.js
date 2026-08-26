"use strict";

const assert = require("node:assert/strict");
const direct = require("./yandex-direct-core.js");

const spec = direct.buildReportSpec({ from: "2026-08-01", to: "2026-08-14" });
assert.equal(spec.params.ReportType, "ACCOUNT_PERFORMANCE_REPORT");
assert.deepEqual(spec.params.FieldNames, direct.REPORT_FIELDS);
assert.throws(() => direct.buildReportSpec({ from: "2026-01-01", to: "2026-08-14" }), /90/);

const tsv = [
  "MarketCloser test",
  "Date\tImpressions\tClicks\tCost\tConversions\tConversionRate\tCostPerConversion\tAvgCpc",
  "2026-08-12\t1000\t50\t1500.50\t5\t10\t300.1\t30.01",
  "2026-08-13\t800\t40\t1000\t--\t--\t--\t25",
  "Total rows: 2",
].join("\n");

const rows = direct.parseReportTsv(tsv);
assert.equal(rows.length, 2);
assert.equal(rows[1].Conversions, null);

const snapshot = direct.buildSnapshot(rows, { source: "live", fetchedAt: "2026-08-14T00:00:00.000Z" });
assert.equal(snapshot.totals.impressions, 1800);
assert.equal(snapshot.totals.clicks, 90);
assert.equal(snapshot.totals.cost, 2500.5);
assert.equal(snapshot.totals.conversions, 5);
assert.equal(snapshot.totals.ctr, 5);
assert.equal(snapshot.evidence.verifiedSales, false);

const demo = direct.buildDemoRows({ days: 14, endDate: "2026-08-14" });
assert.equal(demo.length, 14);
assert.equal(demo[13].Date, "2026-08-14");

console.log("yandex-direct-core tests passed");
