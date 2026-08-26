(function attachReviewWorkflowCore(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.MarketCloserReviewWorkflow = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function buildReviewWorkflow() {
  "use strict";

  const nowIso = () => new Date().toISOString();
  const makeId = (prefix) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const clean = (value, limit = 2_000) => String(value || "").trim().slice(0, limit);

  function ensureCase(review = {}) {
    return {
      ...review,
      caseStatus: review.caseStatus || "observed",
      evidence: Array.isArray(review.evidence) ? review.evidence : [],
      responses: Array.isArray(review.responses) ? review.responses : [],
    };
  }

  function createEvidence(raw = {}) {
    return {
      id: raw.id || makeId("evidence"),
      createdAt: raw.createdAt || nowIso(),
      type: clean(raw.type || "internal_record", 80),
      reference: clean(raw.reference, 240),
      finding: ["supports", "contradicts", "inconclusive", "unavailable"].includes(raw.finding) ? raw.finding : "inconclusive",
      note: clean(raw.note, 1_200),
      epistemicStatus: "user_asserted_evidence_reference",
      independentlyVerified: false,
    };
  }

  function evidenceSummary(evidence = []) {
    const supports = evidence.filter((item) => item.finding === "supports").length;
    const contradicts = evidence.filter((item) => item.finding === "contradicts").length;
    const inconclusive = evidence.filter((item) => ["inconclusive", "unavailable"].includes(item.finding)).length;
    return { total: evidence.length, supports, contradicts, inconclusive };
  }

  function proposeReply(review, evidence = []) {
    const summary = evidenceSummary(evidence);
    const themes = Array.isArray(review.themes) ? review.themes : [];
    const subject = themes[0] && themes[0] !== "без классификации" ? ` по теме «${themes[0]}»` : "";
    if (!summary.total || summary.inconclusive === summary.total) {
      return `Спасибо, что описали ситуацию${subject}. Мы проверили доступные записи, но пока не смогли однозначно сопоставить отзыв с конкретным обращением. Напишите, пожалуйста, дату и примерное время визита по контактам из карточки. Не публикуйте в отзыве номер заказа, телефон или другие личные данные.`;
    }
    if (summary.supports > summary.contradicts) {
      return `Спасибо, что сообщили о ситуации${subject}. Мы нашли соответствующий случай во внутреннем учёте и разбираем причину. Не хотим обещать результат до завершения проверки. Пожалуйста, свяжитесь с нами по контактам из карточки, чтобы мы могли ответить по конкретному обращению без публикации личных данных.`;
    }
    if (summary.contradicts > summary.supports) {
      return `Спасибо за обратную связь${subject}. Мы проверили доступные записи и пока не нашли подтверждения описанным обстоятельствам. Это не означает, что ваш опыт невозможен: данных может быть недостаточно. Напишите дату и примерное время обращения по контактам из карточки — проверим повторно без публикации персональных данных.`;
    }
    return `Спасибо за отзыв${subject}. Доступные записи дают противоречивую картину, поэтому мы не будем делать уверенный вывод публично. Пожалуйста, сообщите дату и примерное время обращения по контактам из карточки; это поможет проверить ситуацию без раскрытия личных данных.`;
  }

  function containsPersonalData(text) {
    const value = String(text || "");
    return /[\w.+-]+@[\w.-]+\.[a-zа-я]{2,}/iu.test(value) || /(?:\+?7|8)[\s()-]*\d{3}[\s()-]*\d{3}[\s-]*\d{2}[\s-]*\d{2}/u.test(value) || /\b\d{9,}\b/u.test(value);
  }

  function detectPublicationRisks(text) {
    const value = clean(text, 2_000);
    const risks = [];
    if (/(?:https?:\/\/|www\.|(?:t|wa)\.me\/|bit\.ly\/|clck\.ru\/)/iu.test(value)) {
      risks.push("Обнаружена ссылка. Перед публикацией убедитесь, что она ведёт только на официальный сайт или страницу компании и не является сокращённой.");
    }
    if (/!{3,}/u.test(value) || /\p{Extended_Pictographic}{3,}/u.test(value)) {
      risks.push("Обнаружены повторяющиеся восклицательные знаки или эмодзи, которые могут не пройти модерацию.");
    }
    if (/(?:^|\s)[А-ЯЁ]{5,}(?=\s|[.!?,;:]|$)/u.test(value)) {
      risks.push("Обнаружено слово из пяти и более заглавных букв. Проверьте, что это общепринятая аббревиатура.");
    }
    return risks;
  }

  function validateCandidate({ text, evidence = [], checklist = {} } = {}) {
    const issues = [];
    const candidate = clean(text, 2_000);
    if (candidate.length < 20) issues.push("Ответ должен содержать не менее 20 символов.");
    if (!evidence.length) issues.push("Добавьте хотя бы одну запись доказательной базы или факт недоступности проверки.");
    if (containsPersonalData(candidate)) issues.push("В тексте обнаружены возможные контактные данные или длинный идентификатор.");
    issues.push(...detectPublicationRisks(candidate));
    const required = ["caseChecked", "noPersonalData", "authorityChecked", "toneChecked", "platformPolicyChecked", "currentReviewChecked"];
    if (!required.every((key) => checklist[key] === true)) issues.push("Пользователь должен подтвердить все шесть пунктов проверки.");
    return { ready: issues.length === 0, issues, normalizedText: candidate };
  }

  function createResponse(raw = {}) {
    const status = ["draft", "user_approved", "approval_invalidated", "copy_in_progress", "copied_for_manual_publication", "copy_failed"].includes(raw.status) ? raw.status : "draft";
    return {
      id: raw.id || makeId("response"),
      parentReviewId: clean(raw.parentReviewId, 120),
      createdAt: raw.createdAt || nowIso(),
      text: clean(raw.text, 2_000),
      status,
      evidenceRefs: Array.isArray(raw.evidenceRefs) ? [...new Set(raw.evidenceRefs.map((item) => clean(item, 120)))] : [],
      checklist: raw.checklist || {},
      reviewedBy: status === "draft" ? null : "application_user",
      externalPublicationAuthorized: false,
      externalPublicationObserved: false,
      copiedAt: raw.copiedAt || null,
      supersedesResponseId: raw.supersedesResponseId || null,
      preActionBundle: raw.preActionBundle || null,
      actionAdmission: raw.actionAdmission || null,
      actionLifecycle: raw.actionLifecycle || null,
    };
  }

  function createEvent(type, payload = {}) {
    return {
      eventId: makeId("event"),
      occurredAt: nowIso(),
      type: clean(type, 80),
      payload,
      authorityEffect: "none",
    };
  }

  function redactText(text) {
    return clean(text, 10_000)
      .replace(/[\w.+-]+@[\w.-]+\.[a-zа-я]{2,}/giu, "[email удалён]")
      .replace(/(?:\+?7|8)[\s()-]*\d{3}[\s()-]*\d{3}[\s-]*\d{2}[\s-]*\d{2}/gu, "[телефон удалён]")
      .replace(/\b\d{6,}\b/gu, "[идентификатор удалён]");
  }

  function sanitizeValue(value, mode, key = "") {
    if (mode === "full") return value;
    if (mode === "metadata") {
      if (value === null || ["number", "boolean"].includes(typeof value)) return value;
      if (Array.isArray(value)) return { itemCount: value.length };
      if (value && typeof value === "object") return { keys: Object.keys(value) };
      return value === undefined ? undefined : "[текст исключён]";
    }
    if (typeof value === "string") {
      if (/^(businessName|locality|reference)$/iu.test(key)) return "[локальный идентификатор скрыт]";
      return redactText(value);
    }
    if (Array.isArray(value)) return value.map((item) => sanitizeValue(item, mode, key));
    if (value && typeof value === "object") {
      return Object.fromEntries(Object.entries(value).map(([childKey, childValue]) => [childKey, sanitizeValue(childValue, mode, childKey)]));
    }
    return value;
  }

  function exportUserContext(profile, scenario, mode) {
    if (mode === "metadata") {
      return {
        profile: profile ? { businessType: profile.businessType, horizon: profile.horizon, moduleCount: Array.isArray(profile.modules) ? profile.modules.length : 0 } : null,
        scenario: scenario ? { category: scenario.category, platformLeadShare: scenario.platformLeadShare, reserveWeeks: scenario.reserveWeeks, dataAgeDays: scenario.dataAgeDays } : null,
      };
    }
    return sanitizeValue({ profile, scenario }, mode);
  }

  function exportContinuity(continuity, mode) {
    if (!continuity) return null;
    const base = {
      documentType: continuity.documentType || "marketcloser.continuity-checkpoint",
      schemaVersion: continuity.schemaVersion || "1.0",
      revision: Number(continuity.revision) || 0,
      supersedesRevision: continuity.supersedesRevision ?? null,
      createdAt: continuity.createdAt || null,
      updatedAt: continuity.updatedAt || null,
      mode: continuity.mode === "paused" ? "paused" : "active",
      reviewOn: continuity.reviewOn || "",
      authorityEffect: "none",
      externalActionAuthorized: false,
      hiddenScoreUsed: false,
    };
    if (mode === "metadata") {
      base.configuredFieldCount = ["purpose", "nextStep", "completionEvidence", "stopCondition", "reviewOn"].filter((key) => Boolean(continuity[key])).length;
      return base;
    }
    return { ...base, ...sanitizeValue({
      purpose: continuity.purpose,
      nextStep: continuity.nextStep,
      completionEvidence: continuity.completionEvidence,
      stopCondition: continuity.stopCondition,
    }, mode) };
  }

  function exportCase(review, mode) {
    const base = {
      id: review.id,
      date: review.date,
      rating: review.rating,
      themes: review.themes,
      epistemicStatus: review.epistemicStatus,
      caseStatus: review.caseStatus,
      evidence: (review.evidence || []).map((item) => ({
        id: item.id,
        createdAt: item.createdAt,
        type: item.type,
        reference: mode === "full" ? item.reference : mode === "redacted" ? "[локальная ссылка скрыта]" : undefined,
        finding: item.finding,
        note: mode === "full" ? item.note : mode === "redacted" ? redactText(item.note) : undefined,
        epistemicStatus: item.epistemicStatus,
        independentlyVerified: item.independentlyVerified,
      })),
      responses: (review.responses || []).map((item) => ({
        id: item.id,
        parentReviewId: item.parentReviewId,
        createdAt: item.createdAt,
        text: mode === "full" ? item.text : mode === "redacted" ? redactText(item.text) : undefined,
        status: item.status,
        evidenceRefs: item.evidenceRefs,
        checklist: item.checklist,
        reviewedBy: item.reviewedBy,
        externalPublicationAuthorized: item.externalPublicationAuthorized,
        externalPublicationObserved: item.externalPublicationObserved,
        copiedAt: item.copiedAt,
        supersedesResponseId: item.supersedesResponseId,
        preActionBundle: item.preActionBundle || null,
        actionAdmission: item.actionAdmission || null,
        actionLifecycle: item.actionLifecycle || null,
      })),
    };
    if (mode !== "metadata") base.reviewText = mode === "full" ? review.text : redactText(review.text);
    return JSON.parse(JSON.stringify(base));
  }

  function buildAudit({ reviews = [], events = [], profile = null, scenario = null, continuity = null, projectCore = null, exportMode = "redacted", developerNote = "", appVersion = "0.5.3-pilot" } = {}) {
    const mode = ["redacted", "metadata", "full"].includes(exportMode) ? exportMode : "redacted";
    const cases = reviews.map((review) => exportCase(ensureCase(review), mode));
    const counts = cases.reduce((acc, item) => {
      acc.evidence += item.evidence.length;
      acc.responses += item.responses.length;
      acc.approvedResponses += item.responses.filter((response) => ["user_approved", "copied_for_manual_publication"].includes(response.status)).length;
      return acc;
    }, { reviews: cases.length, evidence: 0, responses: 0, approvedResponses: 0, events: events.length });
    return {
      documentType: "marketcloser.pilot-audit",
      schemaVersion: "0.4",
      generatedAt: nowIso(),
      exportMode: mode,
      app: {
        name: "MarketCloser",
        version: appVersion,
        architectureProfile: "UU-AAP/T + ограниченное локальное действие",
        localFirst: true,
        localFirstLabel: "данные прежде всего на устройстве",
        backendProfile: "bounded-stateless",
        backendProfileLabel: "ограниченная серверная часть без сохраняемого состояния",
        persistentServerState: false,
        projectCoreVersion: projectCore?.coreVersion || "1.0.0",
      },
      purpose: "Проверенная пользователем обратная связь по пилоту для разработчика; не подтверждение публикации на платформе и не удостоверение истины.",
      privacyNotice: mode === "full" ? "Полный локальный текст включён по явному выбору пользователя." : mode === "metadata" ? "Тексты отзывов и ответов исключены." : "Распространённые контактные данные замаскированы; пользователь всё равно должен проверить файл перед передачей.",
      counts,
      userContext: exportUserContext(profile, scenario, mode),
      projectCore: {
        documentType: projectCore?.documentType || "marketcloser.project-core",
        coreVersion: projectCore?.coreVersion || "1.0.0",
        invariantIds: Array.isArray(projectCore?.fixedInvariants) ? projectCore.fixedInvariants.map((item) => item.id) : ["MC-K1", "MC-K2", "MC-K3", "MC-K4", "MC-K5", "MC-K6", "MC-K7", "MC-K8"],
        digest: projectCore?.integrity?.digest || "8e80dda9183e86885952347826922eafe131a7ec274593d90ef94b6da0008169",
        authorityEffect: "none",
      },
      continuity: exportContinuity(continuity, mode),
      cases,
      events: events.map((event) => ({ ...event, payload: sanitizeValue(event.payload || {}, mode) })),
      developerFeedback: mode === "metadata" ? "[текст исключён]" : mode === "full" ? clean(developerNote, 4_000) : redactText(clean(developerNote, 4_000)),
      authority: {
        exportedBy: "application_user",
        automaticallyTransmitted: false,
        externalPublicationAuthorized: false,
        developerAnalysisAuthorizedOnlyAfterManualSharing: true,
        legalNoticeVersion: "2026-08-26.v5",
        continuityCheckpointAuthorizesExternalAction: false,
      },
      unresolved: [
        "Приложение не проверяет, был ли скопированный ответ опубликован в Яндексе.",
        "Успешная запись в системный буфер обмена не доказывает вставку или публикацию текста.",
        "Введённые пользователем ссылки на доказательства не проверяются пилотом независимо.",
        "Маскировка эвристическая и требует проверки пользователем перед передачей."
      ],
      integrity: { algorithm: "SHA-256", scope: "каноническое содержимое без поля integrity.digest", digest: null },
    };
  }

  function canonicalStringify(value) {
    if (Array.isArray(value)) return `[${value.map(canonicalStringify).join(",")}]`;
    if (value && typeof value === "object") {
      return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalStringify(value[key])}`).join(",")}}`;
    }
    return JSON.stringify(value);
  }

  async function sha256Canonical(value) {
    const canonical = typeof value === "string" ? value : canonicalStringify(value);
    if (typeof crypto !== "undefined" && crypto.subtle) {
      const bytes = new TextEncoder().encode(canonical);
      const hash = await crypto.subtle.digest("SHA-256", bytes);
      return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
    }
    if (typeof require === "function") return require("node:crypto").createHash("sha256").update(canonical).digest("hex");
    throw new Error("SHA-256 is unavailable in this environment");
  }

  function approvalProjection(review, responseLike) {
    const evidenceRefs = Array.isArray(responseLike.evidenceRefs) ? [...new Set(responseLike.evidenceRefs)].sort() : [];
    const evidence = (review.evidence || []).map((item) => ({
      id: item.id,
      createdAt: item.createdAt,
      type: item.type,
      reference: item.reference,
      finding: item.finding,
      note: item.note,
      epistemicStatus: item.epistemicStatus,
      independentlyVerified: item.independentlyVerified,
    }));
    return {
      review: {
        id: review.id,
        date: review.date,
        rating: review.rating,
        text: review.text,
        epistemicStatus: review.epistemicStatus,
      },
      evidence,
      response: {
        text: clean(responseLike.text, 2_000),
        evidenceRefs,
        checklist: responseLike.checklist || {},
      },
    };
  }

  async function addressDocument(document) {
    const copy = JSON.parse(JSON.stringify(document));
    copy.integrity = { algorithm: "SHA-256", scope: "канонический документ без поля integrity.digest", digest: null };
    copy.integrity.digest = await sha256Canonical(copy);
    return copy;
  }

  async function verifyAddressedDocument(document) {
    if (!document?.integrity?.digest) return false;
    const copy = JSON.parse(JSON.stringify(document));
    const expected = copy.integrity.digest;
    copy.integrity.digest = null;
    return expected === await sha256Canonical(copy);
  }

  async function createPreActionBundle({ review, text, evidenceRefs = [], checklist = {}, approvedAt, validityMs = 15 * 60_000 } = {}) {
    const createdAt = approvedAt || nowIso();
    const createdMs = Date.parse(createdAt);
    if (!review || !Number.isFinite(createdMs)) throw new Error("A review and valid approval time are required");
    const boundedValidity = Math.min(30 * 60_000, Math.max(60_000, Number(validityMs) || 15 * 60_000));
    const response = { text, evidenceRefs, checklist };
    const stateHash = await sha256Canonical(approvalProjection(review, response));
    const target = {
      operation: "clipboard.writeText",
      reviewId: String(review.id),
      responseHash: await sha256Canonical(clean(text, 2_000)),
      predecessorStateHash: stateHash,
      authorityScope: "local_clipboard_copy_only",
    };
    const targetHash = await sha256Canonical(target);
    return addressDocument({
      documentType: "marketcloser.pre-action-evidence-bundle",
      schemaVersion: "0.1",
      bundleId: makeId("bundle"),
      createdAt,
      authorizationMustOccurBy: new Date(createdMs + boundedValidity).toISOString(),
      subject: { reviewId: String(review.id), responseStatus: "user_approved" },
      stateEvidence: {
        algorithm: "SHA-256",
        contentHash: stateHash,
        evidenceRefs: [...new Set(evidenceRefs.map((item) => clean(item, 120)))].sort(),
        epistemicStatus: "user_reviewed_not_independently_verified",
      },
      intent: {
        capturedBy: "explicit_user_approval_click",
        scope: "approve_response_content_for_possible_manual_use",
      },
      authority: {
        actor: "application_user",
        scope: "response_content_approval_only",
        platformPublicationAuthorized: false,
      },
      target: { ...target, bindingHash: targetHash },
      nextPhase: "authorize",
      labelsRu: {
        documentType: "пакет оснований перед действием",
        nextPhase: "повторная проверка допуска",
        authorityScope: "только локальное копирование в буфер обмена",
      },
      nonEffects: [
        "bundle_created != clipboard_write",
        "response_approved != platform_publication",
        "approval_now != future_authority",
      ],
    });
  }

  async function authorizeCopy({ bundle, review, response, explicitConfirmation = false, decidedAt } = {}) {
    const decisionTime = decidedAt || nowIso();
    const decisionMs = Date.parse(decisionTime);
    const reasons = [];
    if (!bundle || !review || !response) reasons.push("missing_pre_action_evidence");
    if (bundle && !(await verifyAddressedDocument(bundle))) reasons.push("bundle_integrity_invalid");
    if (response?.status !== "user_approved") reasons.push("response_not_in_approved_state");
    const latest = review?.responses?.[review.responses.length - 1];
    if (!latest || latest.id !== response?.id) reasons.push("response_is_not_current_successor");
    if (!explicitConfirmation) reasons.push("fresh_human_confirmation_missing");
    const horizonMs = Date.parse(bundle?.authorizationMustOccurBy || "");
    if (!Number.isFinite(decisionMs) || !Number.isFinite(horizonMs) || decisionMs > horizonMs) reasons.push("approval_horizon_expired");

    let currentStateHash = null;
    if (review && response) {
      currentStateHash = await sha256Canonical(approvalProjection(review, response));
      if (currentStateHash !== bundle?.stateEvidence?.contentHash) reasons.push("state_or_evidence_changed");
      const responseHash = await sha256Canonical(clean(response.text, 2_000));
      if (responseHash !== bundle?.target?.responseHash) reasons.push("response_target_changed");
    }

    const reasonLabelsRu = {
      missing_pre_action_evidence: "отсутствует пакет оснований перед действием",
      bundle_integrity_invalid: "нарушена целостность пакета оснований",
      response_not_in_approved_state: "ответ не находится в одобренном состоянии",
      response_is_not_current_successor: "ответ больше не является текущей версией",
      fresh_human_confirmation_missing: "нет свежего подтверждения человека",
      approval_horizon_expired: "срок одобрения истёк",
      state_or_evidence_changed: "состояние или доказательства изменились",
      response_target_changed: "текст ответа изменился",
    };

    if (reasons.length) {
      return addressDocument({
        documentType: "marketcloser.authorize-admission",
        schemaVersion: "0.1",
        admissionId: makeId("admission"),
        decidedAt: decisionTime,
        decision: "denied",
        reasons: [...new Set(reasons)],
        reasonsRu: [...new Set(reasons)].map((reason) => reasonLabelsRu[reason] || "неизвестная причина запрета"),
        bundleHash: bundle?.integrity?.digest || null,
        currentStateHash,
        permit: null,
        nextPhase: "stop",
        labelsRu: { documentType: "решение о допуске", decision: "запрещено", nextPhase: "остановка" },
        nonEffects: ["denial != execute", "denial != authority_creation"],
      });
    }

    const permitExpiresAt = new Date(Math.min(decisionMs + 60_000, horizonMs)).toISOString();
    return addressDocument({
      documentType: "marketcloser.authorize-admission",
      schemaVersion: "0.1",
      admissionId: makeId("admission"),
      decidedAt: decisionTime,
      decision: "admissible",
      reasons: [],
      reasonsRu: [],
      bundleHash: bundle.integrity.digest,
      currentStateHash,
      permit: {
        permitId: makeId("permit"),
        operation: "clipboard.writeText",
        targetBindingHash: bundle.target.bindingHash,
        predecessorStateHash: bundle.stateEvidence.contentHash,
        oneShot: true,
        consumed: false,
        expiresAt: permitExpiresAt,
        authorityScope: "local_clipboard_copy_only",
      },
      nextPhase: "execute",
      labelsRu: { documentType: "решение о допуске", decision: "допустимо", nextPhase: "исполнение", permit: "одноразовое разрешение" },
      nonEffects: ["authorize_admission != clipboard_write", "clipboard_authority != platform_publication_authority"],
    });
  }

  async function closeCopyLifecycle({ admission, executedAt, succeeded = false, method = "clipboard_api", failureClass = null } = {}) {
    const observedAt = executedAt || nowIso();
    const observedMs = Date.parse(observedAt);
    if (!admission || !(await verifyAddressedDocument(admission))) throw new Error("Нарушена целостность решения о допуске к копированию");
    if (admission.decision !== "admissible" || !admission.permit || admission.permit.consumed) throw new Error("Решение о допуске не разрешает копирование");
    if (!Number.isFinite(observedMs) || observedMs < Date.parse(admission.decidedAt) || observedMs > Date.parse(admission.permit.expiresAt)) throw new Error("Одноразовое разрешение истекло или время исполнения недопустимо");
    return addressDocument({
      documentType: "marketcloser.bounded-action-lifecycle",
      schemaVersion: "0.1",
      lifecycleId: makeId("lifecycle"),
      admissionHash: admission.integrity.digest,
      targetBindingHash: admission.permit.targetBindingHash,
      phases: {
        execute: {
          executedAt: observedAt,
          operation: admission.permit.operation,
          method,
          invocationEmitted: true,
          permitConsumed: true,
          succeeded: Boolean(succeeded),
          failureClass: succeeded ? null : clean(failureClass || "clipboard_api_rejected", 120),
        },
        observe: {
          observedAt,
          browserAcknowledgedClipboardWrite: Boolean(succeeded),
          pasteObserved: false,
          platformPublicationObserved: false,
        },
        close: {
          closedAt: observedAt,
          scopeExhausted: true,
          successorState: succeeded ? "copied_not_published" : "copy_failed_not_published",
          successorActionAuthorized: false,
        },
      },
      labelsRu: {
        documentType: "ограниченный жизненный цикл действия",
        execute: "исполнение",
        observe: "наблюдение исхода",
        close: "закрытие полномочия",
        successorState: succeeded ? "скопировано, публикация не наблюдалась" : "копирование не удалось, публикация не наблюдалась",
      },
      nonEffects: [
        "clipboard_success != paste_observed",
        "clipboard_success != platform_publication",
        "closed_scope != future_authority",
      ],
      nonEffectsRu: [
        "успешное копирование не доказывает вставку",
        "успешное копирование не доказывает публикацию на платформе",
        "закрытое полномочие не создаёт полномочие на будущее",
      ],
    });
  }

  async function finalizeAudit(audit) {
    const copy = JSON.parse(JSON.stringify(audit));
    copy.events = await Promise.all((copy.events || []).map(async (event) => {
      const committed = { ...event };
      delete committed.commitment;
      return {
        ...committed,
        commitment: {
          algorithm: "SHA-256",
          digest: await sha256Canonical(committed),
          payloadRetention: copy.exportMode === "full" ? "local" : "selective",
          semanticsProven: false,
        },
      };
    }));
    copy.integrity.digest = null;
    copy.integrity.digest = await sha256Canonical(copy);
    return copy;
  }

  return {
    ensureCase,
    createEvidence,
    evidenceSummary,
    proposeReply,
    containsPersonalData,
    detectPublicationRisks,
    validateCandidate,
    createResponse,
    createEvent,
    redactText,
    buildAudit,
    canonicalStringify,
    createPreActionBundle,
    authorizeCopy,
    closeCopyLifecycle,
    verifyAddressedDocument,
    finalizeAudit,
  };
});
