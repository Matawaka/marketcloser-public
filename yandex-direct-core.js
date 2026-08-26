(function attachYandexDirectCore(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.MarketCloserYandexDirectCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function buildYandexDirectCore() {
  "use strict";

  const MAX_REPORT_DAYS = 90;
  const REPORT_FIELDS = Object.freeze([
    "Date",
    "Impressions",
    "Clicks",
    "Cost",
    "Conversions",
    "ConversionRate",
    "CostPerConversion",
    "AvgCpc",
  ]);

  const round = (value, digits = 2) => {
    const factor = 10 ** digits;
    return Math.round((Number(value) + Number.EPSILON) * factor) / factor;
  };

  function parseIsoDate(value, label) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) throw new Error(`${label}: ожидается дата YYYY-MM-DD`);
    const date = new Date(`${value}T00:00:00Z`);
    if (Number.isNaN(date.getTime())) throw new Error(`${label}: дата недействительна`);
    return date;
  }

  function dateRangeDays(from, to) {
    const fromDate = parseIsoDate(from, "Начало периода");
    const toDate = parseIsoDate(to, "Конец периода");
    const days = Math.floor((toDate - fromDate) / 86_400_000) + 1;
    if (days < 1) throw new Error("Начало периода не может быть позже конца");
    if (days > MAX_REPORT_DAYS) throw new Error(`Период ограничен ${MAX_REPORT_DAYS} днями`);
    return days;
  }

  function buildReportSpec({ from, to, reportName = "marketcloser-readonly" } = {}) {
    dateRangeDays(from, to);
    return {
      params: {
        SelectionCriteria: { DateFrom: from, DateTo: to },
        FieldNames: [...REPORT_FIELDS],
        ReportName: String(reportName).replace(/[^a-zA-Z0-9._-]/g, "-").slice(0, 80),
        ReportType: "ACCOUNT_PERFORMANCE_REPORT",
        DateRangeType: "CUSTOM_DATE",
        Format: "TSV",
        IncludeVAT: "YES",
        IncludeDiscount: "NO",
      },
    };
  }

  function parseTsvLine(line) {
    const values = [];
    let value = "";
    let quoted = false;
    for (let index = 0; index < line.length; index += 1) {
      const char = line[index];
      if (char === '"') {
        if (quoted && line[index + 1] === '"') {
          value += '"';
          index += 1;
        } else {
          quoted = !quoted;
        }
      } else if (char === "\t" && !quoted) {
        values.push(value);
        value = "";
      } else {
        value += char;
      }
    }
    values.push(value);
    return values;
  }

  function numberOrNull(value) {
    if (value === undefined || value === null || value === "" || value === "--") return null;
    const normalized = String(value).replace(/\s/g, "").replace(",", ".");
    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? parsed : null;
  }

  function parseReportTsv(tsv) {
    const lines = String(tsv || "").replace(/^\uFEFF/, "").split(/\r?\n/).filter(Boolean);
    const headerIndex = lines.findIndex((line) => {
      const fields = parseTsvLine(line);
      return fields.includes("Date") && fields.includes("Impressions") && fields.includes("Clicks") && fields.includes("Cost");
    });
    if (headerIndex < 0) throw new Error("В отчёте не найдена строка обязательных полей");
    const headers = parseTsvLine(lines[headerIndex]);
    const rows = [];
    for (const line of lines.slice(headerIndex + 1)) {
      const cells = parseTsvLine(line);
      if (cells.length !== headers.length || !/^\d{4}-\d{2}-\d{2}$/.test(cells[headers.indexOf("Date")] || "")) continue;
      const row = {};
      headers.forEach((header, index) => {
        row[header] = header === "Date" ? cells[index] : numberOrNull(cells[index]);
      });
      rows.push(row);
    }
    if (!rows.length) throw new Error("Отчёт не содержит дневных строк статистики");
    return rows;
  }

  function sum(rows, field) {
    return rows.reduce((total, row) => total + (Number.isFinite(row[field]) ? row[field] : 0), 0);
  }

  function buildSnapshot(rows, { source = "live", fetchedAt = new Date().toISOString(), currency = "RUB" } = {}) {
    if (!Array.isArray(rows) || !rows.length) throw new Error("Для снимка нужны строки отчёта");
    const ordered = [...rows].sort((left, right) => left.Date.localeCompare(right.Date));
    const impressions = sum(ordered, "Impressions");
    const clicks = sum(ordered, "Clicks");
    const cost = sum(ordered, "Cost");
    const conversions = sum(ordered, "Conversions");
    const ctr = impressions > 0 ? clicks / impressions * 100 : null;
    const avgCpc = clicks > 0 ? cost / clicks : null;
    const costPerConversion = conversions > 0 ? cost / conversions : null;
    const conversionRate = clicks > 0 ? conversions / clicks * 100 : null;
    const latest = ordered[ordered.length - 1].Date;
    const ageDays = Math.max(0, Math.floor((Date.now() - new Date(`${latest}T23:59:59Z`).getTime()) / 86_400_000));
    return {
      schemaVersion: "0.1",
      source,
      fetchedAt,
      period: { from: ordered[0].Date, to: latest, days: ordered.length },
      currency,
      totals: {
        impressions: round(impressions, 0),
        clicks: round(clicks, 0),
        cost: round(cost),
        conversions: round(conversions, 2),
        ctr: ctr === null ? null : round(ctr),
        avgCpc: avgCpc === null ? null : round(avgCpc),
        costPerConversion: costPerConversion === null ? null : round(costPerConversion),
        conversionRate: conversionRate === null ? null : round(conversionRate),
      },
      daily: ordered.map((row) => ({
        date: row.Date,
        impressions: round(row.Impressions || 0, 0),
        clicks: round(row.Clicks || 0, 0),
        cost: round(row.Cost || 0),
        conversions: round(row.Conversions || 0, 2),
      })),
      evidence: {
        sourceClass: source === "live" ? "platform_api" : "synthetic_demo",
        ageDays,
        verifiedSales: false,
        incrementalEffectProven: false,
        limitations: [
          "Клики и конверсии платформы не равны подтверждённым продажам.",
          "Отчёт не показывает, сколько продаж появилось именно благодаря рекламе.",
          "Расход включает НДС согласно параметрам запроса, но не внутренние расходы бизнеса.",
        ],
      },
    };
  }

  function buildDemoRows({ days = 14, endDate } = {}) {
    const cappedDays = Math.min(MAX_REPORT_DAYS, Math.max(3, Number(days) || 14));
    const end = endDate ? parseIsoDate(endDate, "Конец демопериода") : new Date();
    const rows = [];
    for (let offset = cappedDays - 1; offset >= 0; offset -= 1) {
      const date = new Date(end.getTime() - offset * 86_400_000);
      const index = cappedDays - 1 - offset;
      const impressions = 860 + (index % 5) * 118 + (index % 3) * 37;
      const clicks = 38 + (index % 4) * 6;
      const cost = 1320 + (index % 6) * 145;
      const conversions = index % 5 === 0 ? 2 : index % 3 === 0 ? 4 : 3;
      rows.push({
        Date: date.toISOString().slice(0, 10),
        Impressions: impressions,
        Clicks: clicks,
        Cost: cost,
        Conversions: conversions,
        ConversionRate: clicks ? conversions / clicks * 100 : null,
        CostPerConversion: conversions ? cost / conversions : null,
        AvgCpc: clicks ? cost / clicks : null,
      });
    }
    return rows;
  }

  return {
    MAX_REPORT_DAYS,
    REPORT_FIELDS,
    buildReportSpec,
    parseReportTsv,
    buildSnapshot,
    buildDemoRows,
    dateRangeDays,
  };
});
