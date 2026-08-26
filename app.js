(function initMarketCloser() {
  "use strict";

  const core = window.MarketCloserDecisionCore;
  const terminology = window.MarketCloserRussianTerminology;
  const workflow = window.MarketCloserReviewWorkflow;
  const SCENARIO_KEY = "marketcloser.scenario.v1";
  const REVIEW_CASES_KEY = "marketcloser.review-cases.v2";
  const AUDIT_EVENTS_KEY = "marketcloser.audit-events.v2";
  const PROFILE_KEY = "marketcloser.profile.v1";
  const CONTINUITY_KEY = "marketcloser.continuity.v1";
  const APP_VERSION = "0.5.3-pilot";
  const MAX_AUDIT_EVENTS = 2_000;
  const currency = new Intl.NumberFormat("ru-RU", { style: "currency", currency: "RUB", maximumFractionDigits: 0 });
  const integer = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 0 });
  const $ = (selector, parent = document) => parent.querySelector(selector);
  const $$ = (selector, parent = document) => [...parent.querySelectorAll(selector)];
  const form = $("#scenario-form");

  const demoReviews = [
    { id: "r-1", date: "2026-08-21", rating: 2, text: "Ждал заказ почти 35 минут, хотя людей было немного. Детали визита могу сообщить лично." },
    { id: "r-2", date: "2026-08-17", rating: 3, text: "В Картах написано до 22:00, но в 21:35 было закрыто." },
    { id: "r-3", date: "2026-08-10", rating: 5, text: "Уютное место, вежливый персонал и хороший кофе." },
  ].map((review) => workflow.ensureCase(core.analyzeReview(review)));

  const storedReviews = readStored(REVIEW_CASES_KEY, demoReviews);
  const storedEvents = readStored(AUDIT_EVENTS_KEY, []);
  const storedScenario = readStored(SCENARIO_KEY, null);
  const state = {
    result: null,
    activeReviewId: null,
    reviews: (Array.isArray(storedReviews) ? storedReviews : demoReviews).map(workflow.ensureCase),
    auditEvents: Array.isArray(storedEvents) ? storedEvents : [],
    copyPending: false,
    scenarioSource: storedScenario ? "user" : "demo",
  };

  function readStored(key, fallback) {
    try {
      const value = JSON.parse(localStorage.getItem(key));
      return value === null ? fallback : value;
    } catch (_error) {
      return fallback;
    }
  }

  function store(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (_error) {
      return false;
    }
  }

  function persistCases() {
    store(REVIEW_CASES_KEY, state.reviews);
  }

  function recordEvent(type, payload = {}) {
    state.auditEvents.push(workflow.createEvent(type, payload));
    if (state.auditEvents.length > MAX_AUDIT_EVENTS) state.auditEvents.splice(0, state.auditEvents.length - MAX_AUDIT_EVENTS);
    store(AUDIT_EVENTS_KEY, state.auditEvents);
    renderAuditCounts();
  }

  function readForm() {
    return Object.fromEntries(new FormData(form).entries());
  }

  function formatMaybe(value, formatter = integer, empty = "нет данных") {
    return value === null || value === undefined || Number.isNaN(value) ? empty : formatter.format(value);
  }

  function setText(selector, value) {
    const node = $(selector);
    if (node) node.textContent = value;
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>'"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#039;", '"': "&quot;" }[char]));
  }

  function metricRow(label, value, tone, note) {
    return `<div class="metric-row"><div><span>${label}</span><small>${note}</small></div><strong class="tone-${tone}">${value}</strong></div>`;
  }

  function renderSummary(result) {
    document.documentElement.style.setProperty("--risk-angle", `${result.fragility * 3.6}deg`);
    setText("#business-title", result.input.businessName);
    setText("#business-context", `${result.input.category} · ${result.input.locality}`);
    setText("#risk-value", result.fragility);
    setText("#risk-band", result.band.label);
    setText("#bad-news", result.badNews);
    setText("#evidence-value", `${result.evidence.coverage}%`);
    setText("#dependency-value", `${result.metrics.platform}%`);
    setText("#review-risk-value", `${result.metrics.review}%`);
    setText("#updated-at", `Расчёт: ${new Date(result.generatedAt).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}`);

    const economics = result.metrics.economics;
    $("#economics-list").innerHTML = [
      metricRow("Цена лида", formatMaybe(economics.costPerLead, currency), "neutral", "событие, не продажа"),
      metricRow("Цена продажи", formatMaybe(economics.costPerSale, currency), economics.costPerSale > result.input.grossProfitPerSale ? "danger" : "warning", "только подтверждённые продажи"),
      metricRow("Условная отдача на рекламу", economics.romi === null ? "нет данных" : `${economics.romi}%`, economics.romi !== null && economics.romi < 0 ? "danger" : "warning", "не доказанная окупаемость"),
      metricRow("Резерв", `${result.input.reserveWeeks} нед.`, result.input.reserveWeeks < 8 ? "danger" : "safe", "до финансового ограничения"),
    ].join("");
    setText("#economics-caveat", economics.caveat);

    const yandex = Math.round(result.input.platformLeadShare);
    const other = Math.max(0, 100 - yandex);
    $("#channel-bar").innerHTML = `<span class="channel-yandex" style="width:${yandex}%"></span><span class="channel-other" style="width:${other}%"></span>`;
    setText("#channel-yandex", `${yandex}%`);
    setText("#channel-other", `${other}%`);
    setText("#channel-warning", result.input.independentChannels <= 1
      ? "Резервного канала фактически нет. Это концентрация, а не стратегия."
      : `Независимых каналов: ${result.input.independentChannels}. Их качество ещё нужно подтвердить продажами.`);
  }

  function renderFailures(result) {
    $("#failure-list").innerHTML = result.failureModes.map((item, index) => `
      <article class="failure-item severity-${item.severity}"><div class="failure-index">0${index + 1}</div><div><div class="failure-heading"><span class="severity-dot"></span><h3>${item.title}</h3></div><p>${item.detail}</p><small><b>Граница:</b> ${item.boundary}</small></div></article>`).join("");
    $("#gate-list").innerHTML = result.gates.map((gate) => `
      <article class="gate-item"><span class="gate-state ${gate.state}">${gate.state === "blocked" ? "заблокировано" : "решение человека"}</span><h3>${gate.action}</h3><p>${gate.reason}</p><small>Полномочие: ${gate.authority}</small></article>`).join("");
  }

  function renderActions(result) {
    $("#action-list").innerHTML = result.actions.map((action) => `
      <article class="action-card"><div class="action-number">${String(action.priority).padStart(2, "0")}</div><div class="action-body"><div class="action-meta"><span>${action.owner}</span><span>${action.horizon}</span><span>${action.reversible ? "обратимо" : "публикация необратима"}</span></div><h3>${action.title}</h3><dl><div><dt>Критерий</dt><dd>${action.success}</dd></div><div><dt>Стоп</dt><dd>${action.stop}</dd></div></dl></div></article>`).join("");
  }

  function renderRealityCheck(result) {
    const isDemo = state.scenarioSource === "demo";
    const evidenceStates = [result.input.attributionEvidence, result.input.financeEvidence, result.input.reviewEvidence];
    const weakCount = evidenceStates.filter((status) => status !== "verified").length + (result.evidence.stale ? 1 : 0);
    const firstAction = result.actions[0];
    const source = $("#reality-check");
    source.dataset.source = isDemo ? "demo" : "user";
    setText("#scenario-source", isDemo ? "Вымышленный пример" : "Ваш черновик");
    setText("#reality-title", isDemo ? "Это не оценка вашего бизнеса" : "Вывод зависит от качества введённых данных");
    setText("#reality-summary", isDemo
      ? "Сейчас показаны демонстрационные числа. Замените хотя бы долю обращений из Яндекса, денежный запас, рекламный расход и подтверждённые оплаты."
      : weakCount
        ? `Вы ввели свои числа, но ${weakCount} ${weakCount === 1 ? "основание требует" : "основания требуют"} дополнительной проверки. Не принимайте необратимое решение по одному этому расчёту.`
        : "Все три источника отмечены как сверенные, но это отметка пользователя, а не независимая проверка приложения.");
    setText("#first-action-title", firstAction?.title || "Проверить исходные данные");
    setText("#first-action-meta", firstAction ? `${firstAction.owner} · ${firstAction.horizon}` : "до любых затрат");
    setText("#assumption-count", isDemo ? "все" : String(weakCount));
    setText("#assumption-label", isDemo
      ? "числа взяты из примера"
      : weakCount === 0
        ? "отмечены как сверенные"
        : weakCount === 1
          ? "основание требует проверки"
          : "основания требуют проверки");
    $("#assumption-list").innerHTML = [
      isDemo ? "Все исходные числа вымышлены и служат только для демонстрации интерфейса." : null,
      `Источник обращений: ${result.evidence.statuses.attribution}; приложение не сверяет его с кассой автоматически.`,
      `Продажи и прибыль: ${result.evidence.statuses.finance}; расход нельзя считать окупившимся только по кликам или обращениям.`,
      `Отзывы: ${result.evidence.statuses.reviews}; текст отзыва остаётся утверждением клиента, пока вы не нашли случай в своём учёте.`,
      `Давность данных: ${result.input.dataAgeDays} дн.; условия платформы и состояние бизнеса могли измениться.`,
    ].filter(Boolean).map((item) => `<li>${escapeHtml(item)}</li>`).join("");
  }

  function renderEvidence(result) {
    const entries = [
      ["Источник обращений", result.evidence.statuses.attribution, result.input.attributionEvidence],
      ["Продажи и прибыль", result.evidence.statuses.finance, result.input.financeEvidence],
      ["Отзывы и рейтинг", result.evidence.statuses.reviews, result.input.reviewEvidence],
      ["Свежесть наблюдения", `${result.input.dataAgeDays} дн.`, result.evidence.stale ? "unknown" : "verified"],
    ];
    $("#evidence-list").innerHTML = entries.map(([label, value, status]) => `<div class="evidence-line"><span class="evidence-status status-${status}"></span><div><strong>${label}</strong><small>${value}</small></div></div>`).join("");
    setText("#evidence-warning", result.evidence.stale ? "Данные старше 30 дней. Старое наблюдение не даёт полномочия на новое действие." : "Свежесть приемлема только для этого снимка; она не переносится на следующий цикл.");
  }

  function latestResponse(review) {
    return review.responses[review.responses.length - 1] || null;
  }

  function latestApprovedResponse(review) {
    const latest = latestResponse(review);
    return latest?.status === "user_approved" && latest.preActionBundle ? latest : null;
  }

  function caseLabel(review) {
    const latest = latestResponse(review);
    if (!latest) return { text: "нет ответа", tone: "observed" };
    if (latest.status === "copied_for_manual_publication") return { text: "скопирован, не опубликован", tone: "copied" };
    if (latest.status === "copy_failed") return { text: "копирование не подтверждено", tone: "draft" };
    if (latest.status === "copy_in_progress") return { text: "попытка не закрыта", tone: "draft" };
    if (latest.status === "approval_invalidated") return { text: "одобрение устарело", tone: "draft" };
    if (latest.status === "user_approved") return { text: "одобрен пользователем", tone: "approved" };
    return { text: "черновик", tone: "draft" };
  }

  function renderReviews() {
    $("#reviews-body").innerHTML = state.reviews.map((review) => {
      const status = caseLabel(review);
      const approved = latestApprovedResponse(review);
      return `<tr><td><span class="rating-pill rating-${review.rating}">${review.rating}.0</span><small>${review.date}</small></td><td><p>${escapeHtml(review.text)}</p><div class="theme-list">${review.themes.map((theme) => `<span>${escapeHtml(theme)}</span>`).join("")}</div></td><td><span class="claim-state">непроверенное утверждение</span><small>${review.verification === "possible" ? "можно искать кейс в учёте" : "мало идентификаторов для проверки"}</small></td><td><span class="reply-state reply-${status.tone}">${status.text}</span>${approved ? `<p class="reply-preview">${escapeHtml(approved.text)}</p>` : ""}<button class="text-button review-case" type="button" data-review-id="${escapeHtml(review.id)}">Открыть кейс</button></td></tr>`;
    }).join("");
    setText("#review-count-label", `${state.reviews.length} локальных наблюдений`);
    renderAuditCounts();
  }

  function recalculate(event) {
    if (event) event.preventDefault();
    state.result = core.analyze(readForm());
    renderSummary(state.result);
    renderFailures(state.result);
    renderActions(state.result);
    renderEvidence(state.result);
    renderRealityCheck(state.result);
  }

  function setFormValues(values) {
    Object.entries(values).forEach(([key, value]) => {
      const field = form.elements.namedItem(key);
      if (field) field.value = value;
    });
  }

  function saveScenario() {
    store(SCENARIO_KEY, core.normalizeInput(readForm()));
  }

  function loadInitialScenario() {
    setFormValues(storedScenario || core.DEFAULT_INPUT);
    recalculate();
  }

  function loadDefaults() {
    localStorage.removeItem(SCENARIO_KEY);
    state.scenarioSource = "demo";
    setFormValues(core.DEFAULT_INPUT);
    recalculate();
  }

  function downloadJson(payload, filename) {
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
  }

  function downloadRecord() {
    downloadJson(core.buildDecisionRecord(state.result), `marketcloser-decision-${new Date().toISOString().slice(0, 10)}.json`);
  }

  function activeReview() {
    return state.reviews.find((review) => review.id === state.activeReviewId) || null;
  }

  function responseStatusText(status) {
    return ({ draft: "черновик", user_approved: "одобрен пользователем", approval_invalidated: "одобрение закрыто изменением состояния — требуется новое решение", copy_in_progress: "разрешение потреблено, результат попытки ещё не закрыт", copied_for_manual_publication: "скопирован вручную — публикация не подтверждена", copy_failed: "попытка копирования не подтверждена — требуется новое одобрение" })[status] || status;
  }

  function renderResponseHistory(review) {
    const bundleLabel = terminology.selectTerm("preActionEvidenceBundle");
    $("#response-history").innerHTML = review.responses.length ? review.responses.map((response, index) => `<article class="thread-message company-message"><div class="thread-avatar">Б</div><div><span>Версия ${index + 1} · ${new Date(response.createdAt).toLocaleString("ru-RU")}</span><p>${escapeHtml(response.text)}</p><small>${responseStatusText(response.status)} · доказательств: ${response.evidenceRefs.length} · ${response.preActionBundle ? `${bundleLabel} связан` : `${bundleLabel} не создан`} · публикация: не разрешена</small></div></article>`).join("") : `<p class="empty-state">Ответов пока нет. Предложение помощника не становится ответом компании до проверки пользователя.</p>`;
  }

  function evidenceFindingText(finding) {
    return ({ supports: "поддерживает обстоятельства", contradicts: "противоречит отзыву", inconclusive: "недостаточно данных", unavailable: "проверка недоступна" })[finding] || finding;
  }

  function renderCaseEvidence(review) {
    $("#case-evidence-list").innerHTML = review.evidence.length ? review.evidence.map((item, index) => `<article class="evidence-card finding-${item.finding}"><div><span>#${index + 1} · ${escapeHtml(item.type)}</span><time>${new Date(item.createdAt).toLocaleString("ru-RU")}</time></div><b>${evidenceFindingText(item.finding)}</b><p>${escapeHtml(item.note)}</p><small>Ссылка: ${escapeHtml(item.reference)} · внесено пользователем, независимо не проверено</small></article>`).join("") : `<p class="empty-state">Доказательств нет. Чтобы сохранить или одобрить ответ, добавьте результат проверки — в том числе честную отметку, что проверка недоступна.</p>`;
  }

  function collectChecklist() {
    return Object.fromEntries(["caseChecked", "noPersonalData", "authorityChecked", "toneChecked", "platformPolicyChecked", "currentReviewChecked"].map((name) => [name, $(`#review-case-dialog input[name="${name}"]`).checked]));
  }

  function validateActiveCandidate() {
    const review = activeReview();
    if (!review) return { ready: false, issues: ["Кейс не выбран."], normalizedText: "" };
    const validation = workflow.validateCandidate({ text: $("#response-candidate").value, evidence: review.evidence, checklist: collectChecklist() });
    $("#approve-response").disabled = !validation.ready;
    $("#approval-issues").innerHTML = validation.issues.length ? validation.issues.map((issue) => `<span>${escapeHtml(issue)}</span>`).join("") : `<strong>Формальная проверка пройдена. Ответ всё равно остаётся решением пользователя.</strong>`;
    return validation;
  }

  function renderCase(review, preserveCandidate = false) {
    const status = caseLabel(review);
    setText("#case-status", status.text);
    $("#case-status").className = `case-status reply-${status.tone}`;
    setText("#case-id", `Кейс ${review.id}`);
    setText("#case-rating", `${review.rating}/5`);
    setText("#case-date", review.date);
    setText("#case-review-text", review.text);
    renderResponseHistory(review);
    renderCaseEvidence(review);
    if (!preserveCandidate) {
      const latest = latestResponse(review);
      $("#response-candidate").value = latest ? latest.text : workflow.proposeReply(review, review.evidence);
    }
    const approved = latestApprovedResponse(review);
    $("#copy-approved-response").disabled = !approved;
    $("#copy-approved-response").textContent = approved ? "Скопировать одобренный ответ · разрешение 15 мин" : "Сначала одобрите текущую версию";
    validateActiveCandidate();
  }

  function openReviewCase(reviewId) {
    state.activeReviewId = reviewId;
    const review = activeReview();
    if (!review) return;
    $$("#review-case-dialog .approval-checklist input").forEach((input) => { input.checked = false; });
    renderCase(review);
    $("#review-case-dialog").showModal();
  }

  async function appendResponse(status) {
    const review = activeReview();
    if (!review) return null;
    const text = $("#response-candidate").value.trim();
    if (text.length < 20 || !review.evidence.length || workflow.containsPersonalData(text)) {
      $("#approval-issues").innerHTML = `<span>Версия требует текста от 20 символов, записи проверки и отсутствия обнаруженных персональных данных.</span>`;
      return null;
    }
    const previous = latestResponse(review);
    const evidenceRefs = review.evidence.map((item) => item.id);
    const checklist = status === "draft" ? {} : collectChecklist();
    let preActionBundle = null;
    if (status === "user_approved") {
      try {
        preActionBundle = await workflow.createPreActionBundle({ review, text, evidenceRefs, checklist });
      } catch (_error) {
        $("#approval-issues").innerHTML = `<span>Не удалось криптографически связать состояние кейса. Одобрение остановлено.</span>`;
        return null;
      }
    }
    const response = workflow.createResponse({ parentReviewId: review.id, text, status, evidenceRefs, checklist, preActionBundle, supersedesResponseId: previous?.id || null });
    review.responses.push(response);
    review.caseStatus = status === "draft" ? "drafted" : "user_approved";
    if (status !== "draft") $$("#review-case-dialog .approval-checklist input").forEach((input) => { input.checked = false; });
    persistCases();
    recordEvent(status === "draft" ? "response_version_saved" : "response_approved", { reviewId: review.id, responseId: response.id, status, textLength: response.text.length, evidenceCount: response.evidenceRefs.length, preActionBundleHash: preActionBundle?.integrity?.digest || null, externalPublicationAuthorized: false });
    renderCase(review, true);
    renderReviews();
    return response;
  }

  function renderAuditCounts() {
    const counts = state.reviews.reduce((acc, review) => {
      acc.evidence += review.evidence.length;
      acc.responses += review.responses.length;
      acc.approved += review.responses.filter((response) => ["user_approved", "copied_for_manual_publication"].includes(response.status)).length;
      return acc;
    }, { reviews: state.reviews.length, evidence: 0, responses: 0, approved: 0, events: state.auditEvents.length });
    if ($("#audit-inline-counts")) $("#audit-inline-counts").innerHTML = `<span><b>${counts.responses}</b> версий</span><span><b>${counts.evidence}</b> доказательств</span><span><b>${counts.events}</b> событий</span>`;
    if ($("#audit-counts")) $("#audit-counts").innerHTML = `<div><b>${counts.reviews}</b><span>кейсов</span></div><div><b>${counts.evidence}</b><span>доказательств</span></div><div><b>${counts.responses}</b><span>версий</span></div><div><b>${counts.events}</b><span>событий</span></div>`;
    return counts;
  }

  function openAudit() {
    renderAuditCounts();
    $("#audit-result").hidden = true;
    $("#audit-dialog").showModal();
  }

  form.addEventListener("submit", recalculate);
  form.addEventListener("input", () => {
    state.scenarioSource = "user";
    window.clearTimeout(form._timer);
    form._timer = window.setTimeout(() => { recalculate(); saveScenario(); }, 160);
  });
  $("#reset-scenario").addEventListener("click", loadDefaults);
  $("#start-own-scenario").addEventListener("click", () => {
    form.scrollIntoView({ behavior: "smooth", block: "start" });
    window.setTimeout(() => form.elements.platformLeadShare.focus(), 350);
  });
  $("#show-first-action").addEventListener("click", () => {
    $("#action-list")?.scrollIntoView({ behavior: "smooth", block: "center" });
  });
  $("#download-record").addEventListener("click", downloadRecord);
  $("#fresh-observation").addEventListener("click", () => {
    state.scenarioSource = "user";
    form.elements.namedItem("dataAgeDays").value = 0;
    recalculate();
    saveScenario();
  });

  $("#review-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget).entries());
    const textField = event.currentTarget.elements.text;
    if (workflow.containsPersonalData(data.text)) {
      textField.setCustomValidity("Удалите возможный телефон, адрес электронной почты или длинный идентификатор. Для кейса достаточно обезличенного описания.");
      textField.reportValidity();
      return;
    }
    textField.setCustomValidity("");
    const review = workflow.ensureCase(core.analyzeReview(data));
    state.reviews.unshift(review);
    persistCases();
    recordEvent("review_added", { reviewId: review.id, rating: review.rating, date: review.date });
    event.currentTarget.reset();
    renderReviews();
    openReviewCase(review.id);
  });
  $("#review-form").elements.text.addEventListener("input", (event) => event.currentTarget.setCustomValidity(""));
  $("#reviews-body").addEventListener("click", (event) => {
    const button = event.target.closest(".review-case");
    if (button) openReviewCase(button.dataset.reviewId);
  });
  $("#close-review-case").addEventListener("click", () => $("#review-case-dialog").close());
  $("#case-evidence-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const review = activeReview();
    if (!review) return;
    const rawEvidence = Object.fromEntries(new FormData(event.currentTarget).entries());
    if (workflow.containsPersonalData(`${rawEvidence.reference} ${rawEvidence.note}`)) {
      event.currentTarget.elements.reference.setCustomValidity("Удалите возможный телефон, адрес электронной почты или длинный идентификатор из ссылки и заметки.");
      event.currentTarget.elements.reference.reportValidity();
      return;
    }
    event.currentTarget.elements.reference.setCustomValidity("");
    const evidence = workflow.createEvidence(rawEvidence);
    review.evidence.push(evidence);
    review.caseStatus = "evidence_recorded";
    persistCases();
    recordEvent("evidence_added", { reviewId: review.id, evidenceId: evidence.id, type: evidence.type, finding: evidence.finding });
    event.currentTarget.reset();
    event.currentTarget.elements.finding.value = "inconclusive";
    renderCase(review, true);
    renderReviews();
  });
  [$("#case-evidence-form").elements.reference, $("#case-evidence-form").elements.note].forEach((field) => field.addEventListener("input", () => $("#case-evidence-form").elements.reference.setCustomValidity("")));
  $("#propose-response").addEventListener("click", () => {
    const review = activeReview();
    if (!review) return;
    $("#response-candidate").value = workflow.proposeReply(review, review.evidence);
    validateActiveCandidate();
  });
  $("#response-candidate").addEventListener("input", validateActiveCandidate);
  $$("#review-case-dialog .approval-checklist input").forEach((input) => input.addEventListener("change", validateActiveCandidate));
  $("#save-response-draft").addEventListener("click", () => { void appendResponse("draft"); });
  $("#approve-response").addEventListener("click", async () => {
    const validation = validateActiveCandidate();
    if (validation.ready) await appendResponse("user_approved");
  });
  $("#copy-approved-response").addEventListener("click", async () => {
    if (state.copyPending) return;
    const review = activeReview();
    const approved = review && latestApprovedResponse(review);
    if (!approved) return;
    const rechecked = window.confirm("Перед копированием откройте актуальный отзыв в Яндекс Бизнесе. Подтвердите, что текст отзыва не изменился, вы вправе отвечать от имени компании и ответ всё ещё соответствует действующим правилам.");
    if (!rechecked) return;
    state.copyPending = true;
    $("#copy-approved-response").disabled = true;
    const admission = await workflow.authorizeCopy({ bundle: approved.preActionBundle, review, response: approved, explicitConfirmation: true });
    if (admission.decision !== "admissible") {
      const invalidated = workflow.createResponse({ parentReviewId: review.id, text: approved.text, status: "approval_invalidated", evidenceRefs: approved.evidenceRefs, checklist: approved.checklist, supersedesResponseId: approved.id, actionAdmission: admission });
      review.responses.push(invalidated);
      review.caseStatus = "approval_invalidated";
      persistCases();
      recordEvent("response_copy_blocked", { reviewId: review.id, responseId: invalidated.id, reasons: admission.reasons, admissionHash: admission.integrity.digest, externalActionAttempted: false });
      state.copyPending = false;
      renderCase(review, true);
      renderReviews();
      $("#approval-issues").innerHTML = `<span>Копирование заблокировано: состояние, доказательства или срок одобрения изменились. Старое одобрение закрыто; повторно проверьте текущую версию.</span>`;
      return;
    }
    const attempt = workflow.createResponse({ parentReviewId: review.id, text: approved.text, status: "copy_in_progress", evidenceRefs: approved.evidenceRefs, checklist: approved.checklist, supersedesResponseId: approved.id, actionAdmission: admission });
    review.responses.push(attempt);
    review.caseStatus = "copy_in_progress";
    persistCases();
    recordEvent("response_copy_authorized", { reviewId: review.id, responseId: attempt.id, admissionHash: admission.integrity.digest, externalPublicationAuthorized: false });
    let succeeded = false;
    let failureClass = null;
    try {
      await navigator.clipboard.writeText(approved.text);
      succeeded = true;
    } catch (_error) {
      failureClass = "clipboard_api_rejected";
    }
    let lifecycle;
    try {
      lifecycle = await workflow.closeCopyLifecycle({ admission, succeeded, failureClass });
    } catch (_error) {
      state.copyPending = false;
      recordEvent("response_copy_closure_failed", { reviewId: review.id, responseId: attempt.id, admissionHash: admission.integrity.digest, publicationObserved: false });
      renderCase(review, true);
      renderReviews();
      $("#approval-issues").innerHTML = `<span>Попытка не получила проверяемую квитанцию и оставлена незакрытой. Старое разрешение не используется повторно; создайте новую одобренную версию.</span>`;
      return;
    }
    const successor = workflow.createResponse({
      parentReviewId: review.id,
      text: approved.text,
      status: succeeded ? "copied_for_manual_publication" : "copy_failed",
      evidenceRefs: approved.evidenceRefs,
      checklist: approved.checklist,
      copiedAt: succeeded ? new Date().toISOString() : null,
      supersedesResponseId: attempt.id,
      actionLifecycle: lifecycle,
    });
    review.responses.push(successor);
    review.caseStatus = succeeded ? "copied_not_published" : "copy_failed_not_published";
    persistCases();
    recordEvent(succeeded ? "response_copied" : "response_copy_failed", { reviewId: review.id, responseId: successor.id, prePublicationRecheckConfirmed: true, admissionHash: admission.integrity.digest, lifecycleHash: lifecycle.integrity.digest, clipboardWriteObserved: succeeded, publicationObserved: false });
    renderCase(review, true);
    renderReviews();
    state.copyPending = false;
    if (succeeded) {
      setText("#copy-approved-response", "Скопировано — публикация не выполнена");
    } else {
      $("#response-candidate").focus();
      $("#response-candidate").select();
      $("#approval-issues").innerHTML = `<span>Браузер не подтвердил запись в буфер. Текст только выделен; приложение не записало событие копирования. Для новой попытки требуется повторное одобрение.</span>`;
    }
  });

  $("#open-audit").addEventListener("click", openAudit);
  $("#open-audit-secondary").addEventListener("click", openAudit);
  $("#close-audit").addEventListener("click", () => $("#audit-dialog").close());
  $("#audit-export-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (data.get("auditReviewed") !== "yes" || data.get("sharingAuthority") !== "yes") return;
    const exportMode = data.get("exportMode");
    recordEvent("audit_exported", { exportMode, caseCount: state.reviews.length, eventCountAtExport: state.auditEvents.length + 1, automaticallyTransmitted: false });
    const audit = workflow.buildAudit({
      reviews: state.reviews,
      events: state.auditEvents,
      profile: readStored(PROFILE_KEY, null),
      scenario: state.result?.input || null,
      continuity: readStored(CONTINUITY_KEY, null),
      projectCore: window.MarketCloserProjectCore?.CORE_CONTRACT || null,
      exportMode,
      developerNote: data.get("developerNote"),
      appVersion: APP_VERSION,
    });
    try {
      const finalized = await workflow.finalizeAudit(audit);
      downloadJson(finalized, `marketcloser-audit-${new Date().toISOString().slice(0, 10)}.json`);
      const result = $("#audit-result");
      result.hidden = false;
      result.innerHTML = `<strong>Файл сформирован локально.</strong><span>SHA-256: <code>${finalized.integrity.digest}</code></span><small>Проверьте JSON перед ручной отправкой разработчику.</small>`;
    } catch (_error) {
      const result = $("#audit-result");
      result.hidden = false;
      result.innerHTML = `<strong>Не удалось вычислить контрольную сумму.</strong><small>Экспорт остановлен: неполный аудит не скачан.</small>`;
    }
  });

  $$(".nav-link").forEach((button) => button.addEventListener("click", () => {
    const target = $(`#${button.dataset.target}`);
    target?.scrollIntoView({ behavior: "smooth", block: "start" });
  }));

  window.addEventListener("marketcloser:audit", (event) => {
    const detail = event.detail || {};
    if (typeof detail.type !== "string" || !/^(direct_|continuity_)/u.test(detail.type)) return;
    recordEvent(detail.type, detail.payload || {});
  });

  window.addEventListener("marketcloser:apply-direct-spend", (event) => {
    const detail = event.detail || {};
    if (!Number.isFinite(detail.cost) || detail.cost < 0) return;
    form.elements.directSpend.value = Math.round(detail.cost);
    form.elements.dataAgeDays.value = Math.max(0, Number(detail.ageDays) || 0);
    state.scenarioSource = "user";
    recalculate();
    recordEvent("direct_spend_applied_locally", {
      periodFrom: detail.periodFrom,
      periodTo: detail.periodTo,
      source: detail.source,
      amountIncluded: false,
      changedExternalPlatform: false,
    });
  });

  loadInitialScenario();
  renderReviews();
  renderAuditCounts();
})();
