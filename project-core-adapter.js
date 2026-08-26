(function initProjectCoreAdapter() {
  "use strict";

  const core = window.MarketCloserProjectCore;
  const STORAGE_KEY = "marketcloser.continuity.v1";
  const $ = (selector, parent = document) => parent.querySelector(selector);
  const form = $("#continuity-form");
  const ISSUE_LABELS = Object.freeze({
    purpose_missing: "Не сформулирован смысл продолжения.",
    next_step_missing: "Не выбран один небольшой следующий шаг.",
    completion_evidence_missing: "Не указан проверяемый признак завершения шага.",
    stop_condition_missing: "Не задано условие остановки.",
    review_date_missing: "Не назначена дата пересмотра.",
    checkpoint_stale: "Дата пересмотра прошла; старый план не считается текущим.",
  });

  function readStored() {
    try {
      return core.normalizeContinuity(JSON.parse(localStorage.getItem(STORAGE_KEY)) || core.DEFAULT_CONTINUITY);
    } catch (_error) {
      return core.normalizeContinuity(core.DEFAULT_CONTINUITY);
    }
  }

  function store(value) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
      return true;
    } catch (_error) {
      return false;
    }
  }

  function display(value, fallback) {
    return value || fallback;
  }

  function render(raw = readStored()) {
    const checkpoint = core.normalizeContinuity(raw);
    const assessment = core.assessContinuity(checkpoint);
    const card = $("#continuity-card");
    card.dataset.state = assessment.state;
    $("#continuity-status").textContent = assessment.labelRu;
    $("#continuity-status").className = `continuity-status state-${assessment.state}`;
    $("#continuity-purpose").textContent = display(checkpoint.purpose, "Смысл продолжения ещё не сформулирован.");
    $("#continuity-next-step").textContent = checkpoint.mode === "paused"
      ? "Продолжение приостановлено по явному решению пользователя."
      : display(checkpoint.nextStep, "Выберите один шаг, который можно проверить без расширения полномочий.");
    $("#continuity-stop").textContent = display(checkpoint.stopCondition, "Укажите, при каком условии нужно остановиться и пересмотреть план.");
    $("#continuity-review").textContent = checkpoint.reviewOn ? `Пересмотр: ${checkpoint.reviewOn}` : "Пересмотр не назначен";
    $("#continuity-revision").textContent = checkpoint.revision ? `версия ${checkpoint.revision}` : "не настроено";
    $("#continuity-issues").innerHTML = assessment.issues.length
      ? assessment.issues.map((issue) => `<span>${ISSUE_LABELS[issue] || issue}</span>`).join("")
      : `<strong>${assessment.state === "paused" ? "Пауза не означает отказ от проекта или утрату полномочий." : "Опора полна по форме, но не разрешает внешнее действие."}</strong>`;
    return { checkpoint, assessment };
  }

  function fillForm(checkpoint) {
    form.elements.mode.value = checkpoint.mode;
    form.elements.purpose.value = checkpoint.purpose;
    form.elements.nextStep.value = checkpoint.nextStep;
    form.elements.completionEvidence.value = checkpoint.completionEvidence;
    form.elements.stopCondition.value = checkpoint.stopCondition;
    form.elements.reviewOn.value = checkpoint.reviewOn;
    form.elements.continuityAcknowledged.checked = false;
    $("#continuity-dialog-result").hidden = true;
  }

  function openDialog() {
    fillForm(readStored());
    $("#continuity-dialog").showModal();
  }

  function emit(type, checkpoint, assessment) {
    window.dispatchEvent(new CustomEvent("marketcloser:audit", { detail: {
      type,
      payload: {
        revision: checkpoint.revision,
        mode: checkpoint.mode,
        assessmentState: assessment.state,
        issueCount: assessment.issues.length,
        reviewOn: checkpoint.reviewOn || null,
        hiddenScoreUsed: false,
        authorityEffect: "none",
        externalActionAuthorized: false,
      },
    } }));
  }

  $("#open-continuity").addEventListener("click", openDialog);
  $("#close-continuity").addEventListener("click", () => $("#continuity-dialog").close());
  $("#continuity-template").addEventListener("click", () => {
    const review = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
    form.elements.mode.value = "active";
    form.elements.purpose.value = "Сохранить управляемость бизнеса и не принять платформенную метрику за подтверждённый результат.";
    form.elements.nextStep.value = "Сверить один показатель с кассой или внутренним учётом.";
    form.elements.completionEvidence.value = "Источник, дата и результат сверки записаны.";
    form.elements.stopCondition.value = "Остановиться, если источник недоступен, данные расходятся или шаг требует нового внешнего полномочия.";
    form.elements.reviewOn.value = review;
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const data = new FormData(form);
    if (data.get("continuityAcknowledged") !== "yes") return;
    const previous = readStored();
    const successor = core.createSuccessor(previous, {
      mode: data.get("mode"),
      purpose: data.get("purpose"),
      nextStep: data.get("nextStep"),
      completionEvidence: data.get("completionEvidence"),
      stopCondition: data.get("stopCondition"),
      reviewOn: data.get("reviewOn"),
    });
    if (!store(successor)) {
      const result = $("#continuity-dialog-result");
      result.hidden = false;
      result.textContent = "Не удалось сохранить контрольную точку на устройстве.";
      return;
    }
    const assessment = core.assessContinuity(successor);
    render(successor);
    const type = successor.mode === "paused"
      ? "continuity_pause_recorded"
      : previous.mode === "paused" ? "continuity_resume_prepared" : "continuity_checkpoint_saved";
    emit(type, successor, assessment);
    $("#continuity-dialog").close();
  });

  render();
})();
