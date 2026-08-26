const YANDEX_REPORTS_URL = "https://api.direct.yandex.com/json/v501/reports";
const MAX_BODY_BYTES = 16_384;
const DEFAULT_UPSTREAM_TIMEOUT_MS = 25_000;
const ALLOWED_FIELDS = new Set(["Date", "Impressions", "Clicks", "Cost", "Conversions", "ConversionRate", "CostPerConversion", "AvgCpc"]);

function json(status, payload) {
  return new Response(JSON.stringify(payload), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
}

function validDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || ""));
}

function validateReport(body) {
  const params = body?.params;
  if (!params || params.ReportType !== "ACCOUNT_PERFORMANCE_REPORT" || params.Format !== "TSV" || params.DateRangeType !== "CUSTOM_DATE") throw new Error("Разрешён только ACCOUNT_PERFORMANCE_REPORT в TSV");
  if (params.IncludeVAT !== "YES" || params.IncludeDiscount !== "NO") throw new Error("Параметры стоимости должны быть фиксированы");
  const from = params.SelectionCriteria?.DateFrom;
  const to = params.SelectionCriteria?.DateTo;
  if (!validDate(from) || !validDate(to)) throw new Error("Период отчёта недействителен");
  const days = Math.floor((new Date(`${to}T00:00:00Z`) - new Date(`${from}T00:00:00Z`)) / 86_400_000) + 1;
  if (days < 1 || days > 90) throw new Error("Период должен составлять от 1 до 90 дней");
  if (!Array.isArray(params.FieldNames) || params.FieldNames.some((field) => !ALLOWED_FIELDS.has(field)) || ![...ALLOWED_FIELDS].every((field) => params.FieldNames.includes(field))) throw new Error("Набор полей отчёта не разрешён");
  return { params: { ...params, ReportName: String(params.ReportName || "marketcloser-readonly").replace(/[^a-zA-Z0-9._-]/g, "-").slice(0, 80) } };
}

export default {
  async fetch(request, env) {
    if (request.method !== "POST") return json(405, { message: "Method not allowed" });
    const origin = request.headers.get("Origin");
    if (!env.APP_ORIGIN || origin !== env.APP_ORIGIN) return json(403, { message: "Origin not allowed" });
    const authorization = request.headers.get("Authorization") || "";
    if (!/^Bearer [A-Za-z0-9._~-]+$/.test(authorization)) return json(401, { message: "OAuth token required" });
    const length = Number(request.headers.get("Content-Length") || 0);
    if (length > MAX_BODY_BYTES) return json(413, { message: "Request too large" });
    let report;
    try {
      const text = await request.text();
      if (text.length > MAX_BODY_BYTES) return json(413, { message: "Request too large" });
      report = validateReport(JSON.parse(text));
    } catch (error) {
      return json(400, { message: error instanceof Error ? error.message : "Invalid report" });
    }
    const headers = {
      Authorization: authorization,
      "Accept-Language": "ru",
      "Content-Type": "application/json; charset=utf-8",
      processingMode: "auto",
      returnMoneyInMicros: "false",
      skipReportHeader: "true",
      skipColumnHeader: "false",
      skipReportSummary: "true",
    };
    const clientLogin = request.headers.get("X-Client-Login");
    if (clientLogin) {
      if (!/^[A-Za-z0-9@._-]{1,255}$/.test(clientLogin)) return json(400, { message: "Client-Login is invalid" });
      headers["Client-Login"] = clientLogin;
    }
    const configuredTimeout = Number(env?.UPSTREAM_TIMEOUT_MS || DEFAULT_UPSTREAM_TIMEOUT_MS);
    const timeoutMs = Number.isFinite(configuredTimeout) ? Math.min(30_000, Math.max(1_000, configuredTimeout)) : DEFAULT_UPSTREAM_TIMEOUT_MS;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    const fetchImpl = typeof env?.UPSTREAM_FETCH === "function" ? env.UPSTREAM_FETCH : fetch;
    let upstream;
    try {
      upstream = await fetchImpl(YANDEX_REPORTS_URL, {
        method: "POST",
        headers,
        body: JSON.stringify(report),
        redirect: "error",
        signal: controller.signal,
      });
    } catch (error) {
      return json(controller.signal.aborted ? 504 : 502, {
        message: controller.signal.aborted ? "Yandex Direct request timed out" : "Yandex Direct is unavailable",
      });
    } finally {
      clearTimeout(timeout);
    }
    const responseHeaders = new Headers({
      "Content-Type": upstream.headers.get("Content-Type") || "text/tab-separated-values; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    });
    for (const name of ["retryIn", "reportsInQueue", "RequestId", "Units"]) {
      const value = upstream.headers.get(name);
      if (value) responseHeaders.set(name, value);
    }
    return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
  },
};
