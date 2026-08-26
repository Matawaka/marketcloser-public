(function initYandexDirectAdapter() {
  "use strict";

  const core = window.MarketCloserYandexDirectCore;
  const REQUEST_KEY = "marketcloser.direct-request.v2";
  const $ = (selector, parent = document) => parent.querySelector(selector);
  const form = $("#direct-request-form");
  const money = new Intl.NumberFormat("ru-RU", { style: "currency", currency: "RUB", maximumFractionDigits: 0 });
  const integer = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 0 });
  const decimal = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 });
  const state = { snapshot: null, pending: false };

  function emitAudit(type, payload = {}) {
    window.dispatchEvent(new CustomEvent("marketcloser:audit", { detail: { type, payload } }));
  }

  function storeRequest(value) {
    try {
      localStorage.setItem(REQUEST_KEY, JSON.stringify(value));
    } catch (_error) {
      // Отсутствие localStorage не блокирует одноразовый запрос.
    }
  }

  function metric(label, value, note, tone = "neutral") {
    return `<div class="direct-metric tone-${tone}"><span>${label}</span><strong>${value}</strong><small>${note}</small></div>`;
  }

  function renderChart(snapshot) {
    const chart = $("#direct-cost-chart");
    const max = Math.max(...snapshot.daily.map((row) => row.cost), 1);
    chart.innerHTML = snapshot.daily.map((row) => {
      const height = Math.max(4, Math.round(row.cost / max * 100));
      const label = new Date(`${row.date}T00:00:00`).toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit" });
      return `<span class="direct-chart-bar" style="--bar-height:${height}%" title="${label}: ${money.format(row.cost)}"><i></i><small>${label}</small></span>`;
    }).join("");
  }

  function renderSnapshot(snapshot) {
    state.snapshot = snapshot;
    const totals = snapshot.totals;
    const live = snapshot.source === "live";
    $("#direct-metric-grid").innerHTML = [
      metric("Расход", money.format(totals.cost), "отчёт Директа · с НДС", "warning"),
      metric("Показы", integer.format(totals.impressions), "платформенное событие"),
      metric("Клики", integer.format(totals.clicks), "не лиды и не продажи"),
      metric("CTR", totals.ctr === null ? "—" : `${decimal.format(totals.ctr)}%`, "клики / показы"),
      metric("Средний CPC", totals.avgCpc === null ? "—" : money.format(totals.avgCpc), "расход / клики"),
      metric("Конверсии", decimal.format(totals.conversions), "цели Метрики · не касса", "danger"),
      metric("CPA платформы", totals.costPerConversion === null ? "—" : money.format(totals.costPerConversion), "не цена подтверждённой продажи", "danger"),
      metric("Свежесть", `${snapshot.evidence.ageDays} дн.`, "возраст последнего дня", snapshot.evidence.ageDays > 3 ? "warning" : "safe"),
    ].join("");
    renderChart(snapshot);
    $("#direct-period-label").textContent = `${snapshot.period.from} — ${snapshot.period.to} · ${snapshot.period.days} дн.`;
    $("#direct-fetched-at").textContent = `получено ${new Date(snapshot.fetchedAt).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}`;
    const badge = $("#direct-source-badge");
    badge.textContent = live ? "Реальные данные · отчёты Директа" : "Демо · не данные аккаунта";
    badge.className = `source-badge ${live ? "live" : "demo"}`;
    $("#direct-evidence-label").textContent = live
      ? "Платформа сообщила показы, клики, расход и цели за выбранный период"
      : "Только работоспособность интерфейса на синтетических данных";
    $("#apply-direct-spend").disabled = !live;
    const status = $("#direct-status");
    status.textContent = live ? "Снимок только для чтения получен" : "Демонстрационный режим";
    status.className = `integration-status ${live ? "requested" : "disconnected"}`;
    $("#direct-request-note").textContent = live
      ? `Данные получены однократно за ${snapshot.period.days} дней. Фоновое обновление и права записи отсутствуют.`
      : "Показаны синтетические данные. OAuth, токены и статистика аккаунта отсутствуют.";
    $("#direct-error").hidden = true;
  }

  function showError(message, inDialog = false) {
    const node = inDialog ? $("#direct-dialog-result") : $("#direct-error");
    node.textContent = message;
    node.hidden = false;
  }

  function periodDates(days) {
    const to = new Date();
    const from = new Date(to.getTime() - (days - 1) * 86_400_000);
    return { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) };
  }

  function renderDemo(days = 14, { audit = true } = {}) {
    const rows = core.buildDemoRows({ days });
    const snapshot = core.buildSnapshot(rows, { source: "demo" });
    renderSnapshot(snapshot);
    if (audit) emitAudit("direct_demo_rendered", { periodDays: snapshot.period.days, externalRequestMade: false });
  }

  function toggleLiveFields() {
    const live = form.elements.mode.value === "live";
    $("#direct-live-fields").hidden = !live;
    $("#direct-token-consent").hidden = !live;
    form.elements.token.required = live;
    form.elements.sessionToken.required = live;
  }

  async function requestLiveReport(data) {
    const endpoint = new URL(data.get("endpoint"), window.location.href);
    if (endpoint.origin !== window.location.origin) throw new Error("Разрешён только маршрут серверной части на том же защищённом адресе приложения");
    if (window.location.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(window.location.hostname)) throw new Error("Живое подключение требует HTTPS");
    const days = Number(data.get("period"));
    const dates = periodDates(days);
    const report = core.buildReportSpec({ ...dates, reportName: `marketcloser-${dates.from}-${dates.to}` });
    const headers = { "Content-Type": "application/json", Authorization: `Bearer ${data.get("token")}` };
    const clientLogin = String(data.get("clientLogin") || "").trim();
    if (clientLogin) headers["X-Client-Login"] = clientLogin;
    const response = await fetch(endpoint, { method: "POST", headers, body: JSON.stringify(report), cache: "no-store", credentials: "same-origin" });
    if (response.status === 201 || response.status === 202) {
      const retry = response.headers.get("retryIn");
      throw new Error(`Яндекс формирует офлайн-отчёт${retry ? `; повторите запрос не раньше чем через ${retry} с` : "; повторите запрос позже"}. Фоновый опрос отключён.`);
    }
    const body = await response.text();
    if (!response.ok) {
      let message = `Маршрут вернул HTTP ${response.status}`;
      try {
        const parsed = JSON.parse(body);
        if (parsed.error?.error_detail) message += `: ${parsed.error.error_detail}`;
        else if (parsed.message) message += `: ${parsed.message}`;
      } catch (_error) {
        // Не показываем произвольное тело ответа, чтобы не раскрыть инфраструктурные данные.
      }
      throw new Error(message);
    }
    const rows = core.parseReportTsv(body);
    return core.buildSnapshot(rows, { source: "live" });
  }

  $("#open-direct-request").addEventListener("click", () => $("#direct-dialog").showModal());
  $("#open-direct-settings").addEventListener("click", () => $("#direct-dialog").showModal());
  $("#close-direct-request").addEventListener("click", () => $("#direct-dialog").close());
  $("#direct-mode").addEventListener("change", toggleLiveFields);
  $("#refresh-direct-demo").addEventListener("click", () => renderDemo(Number(form.elements.period.value)));

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (state.pending) return;
    const data = new FormData(form);
    if (data.get("explicitRequest") !== "yes") return;
    const live = data.get("mode") === "live";
    if (live && data.get("sessionToken") !== "yes") return;
    state.pending = true;
    const submit = form.querySelector('[type="submit"]');
    submit.disabled = true;
    $("#direct-dialog-result").hidden = true;
    try {
      if (live) {
        emitAudit("direct_report_requested", { periodDays: Number(data.get("period")), scope: "reports_read_only", externalWriteAuthorized: false, tokenStored: false });
        const snapshot = await requestLiveReport(data);
        renderSnapshot(snapshot);
        storeRequest({ requestedAt: new Date().toISOString(), scope: "reports_read_only", mode: "live", periodDays: snapshot.period.days, oauthTokenStored: false, externalWriteAuthorized: false });
        emitAudit("direct_report_received", { periodFrom: snapshot.period.from, periodTo: snapshot.period.to, rowCount: snapshot.daily.length, metricValuesIncluded: false, verifiedSales: false });
        form.elements.token.value = "";
        $("#direct-dialog").close();
      } else {
        renderDemo(Number(data.get("period")));
        storeRequest({ requestedAt: new Date().toISOString(), scope: "demo_only", mode: "demo", externalRequestMade: false, externalWriteAuthorized: false });
        $("#direct-dialog").close();
      }
    } catch (error) {
      form.elements.token.value = "";
      showError(error instanceof Error ? error.message : "Не удалось получить отчёт", true);
      emitAudit("direct_report_failed", { stage: "read_only_fetch", reasonClass: "connection_or_platform_error", secretIncluded: false, externalWriteAttempted: false });
    } finally {
      state.pending = false;
      submit.disabled = false;
    }
  });

  $("#apply-direct-spend").addEventListener("click", () => {
    const snapshot = state.snapshot;
    if (!snapshot || snapshot.source !== "live") return;
    const confirmed = window.confirm("Перенести наблюдаемый расход из отчёта только для чтения в локальный сценарий? Это не изменит кампанию, но пересчитает рекомендации. Конверсии и клики не будут записаны как подтверждённые продажи.");
    if (!confirmed) return;
    window.dispatchEvent(new CustomEvent("marketcloser:apply-direct-spend", { detail: {
      cost: snapshot.totals.cost,
      ageDays: snapshot.evidence.ageDays,
      periodFrom: snapshot.period.from,
      periodTo: snapshot.period.to,
      source: "yandex_direct_reports",
    } }));
  });

  toggleLiveFields();
  renderDemo(14, { audit: false });
})();
