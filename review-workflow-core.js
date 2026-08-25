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
    const status = ["draft", "user_approved", "copied_for_manual_publication"].includes(raw.status) ? raw.status : "draft";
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
      })),
    };
    if (mode !== "metadata") base.reviewText = mode === "full" ? review.text : redactText(review.text);
    return JSON.parse(JSON.stringify(base));
  }

  function buildAudit({ reviews = [], events = [], profile = null, scenario = null, exportMode = "redacted", developerNote = "", appVersion = "0.2" } = {}) {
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
      schemaVersion: "0.2",
      generatedAt: nowIso(),
      exportMode: mode,
      app: { name: "MarketCloser", version: appVersion, architectureProfile: "UU-AAP/T-inspired", serverless: true },
      purpose: "User-reviewed pilot feedback for the developer; not a platform publication receipt or truth certification.",
      privacyNotice: mode === "full" ? "Full local text included by explicit user choice." : mode === "metadata" ? "Review and response text omitted." : "Common contact patterns redacted; the user must still review the file before sharing.",
      counts,
      userContext: exportUserContext(profile, scenario, mode),
      cases,
      events: events.map((event) => ({ ...event, payload: sanitizeValue(event.payload || {}, mode) })),
      developerFeedback: mode === "metadata" ? "[текст исключён]" : mode === "full" ? clean(developerNote, 4_000) : redactText(clean(developerNote, 4_000)),
      authority: {
        exportedBy: "application_user",
        automaticallyTransmitted: false,
        externalPublicationAuthorized: false,
        developerAnalysisAuthorizedOnlyAfterManualSharing: true,
        legalNoticeVersion: "2026-08-25.v3",
      },
      unresolved: [
        "The application does not verify that a copied response was published in Yandex.",
        "User-entered evidence references are not independently verified by the pilot.",
        "Redaction is heuristic and requires user review before sharing."
      ],
      integrity: { algorithm: "SHA-256", scope: "canonical payload with integrity.digest omitted", digest: null },
    };
  }

  function canonicalStringify(value) {
    if (Array.isArray(value)) return `[${value.map(canonicalStringify).join(",")}]`;
    if (value && typeof value === "object") {
      return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalStringify(value[key])}`).join(",")}}`;
    }
    return JSON.stringify(value);
  }

  async function finalizeAudit(audit) {
    const copy = JSON.parse(JSON.stringify(audit));
    copy.integrity.digest = null;
    const canonical = canonicalStringify(copy);
    let digest;
    if (typeof crypto !== "undefined" && crypto.subtle) {
      const bytes = new TextEncoder().encode(canonical);
      const hash = await crypto.subtle.digest("SHA-256", bytes);
      digest = [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
    } else if (typeof require === "function") {
      digest = require("node:crypto").createHash("sha256").update(canonical).digest("hex");
    } else {
      throw new Error("SHA-256 is unavailable in this environment");
    }
    copy.integrity.digest = digest;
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
    finalizeAudit,
  };
});
