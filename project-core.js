(function attachProjectCore(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.MarketCloserProjectCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function buildProjectCore() {
  "use strict";

  const CORE_CONTRACT = {
    documentType: "marketcloser.project-core",
    schemaVersion: "1.0",
    coreVersion: "1.0.0",
    status: "stable-pilot-boundary",
    normativeBasis: {
      protocol: "UU-AAP",
      profile: "UU-AAP/T",
      sustainabilityKernel: "v0.1",
      relationship: "downstream implementation; not a canonical successor or endorsement",
    },
    fixedInvariants: [
      { id: "MC-K1", statement: "information and observation do not create authority", uuAapRefs: ["K2"] },
      { id: "MC-K2", statement: "uncertainty, missing evidence and staleness remain visible", uuAapRefs: ["K3"] },
      { id: "MC-K3", statement: "capability expansion requires a fresh attributable authorization event", uuAapRefs: ["K4"] },
      { id: "MC-K4", statement: "pause preserves history but not mutable external permission", uuAapRefs: ["K5"] },
      { id: "MC-K5", statement: "user data remains local by default and collection is minimized", uuAapRefs: ["K1", "K10"] },
      { id: "MC-K6", statement: "external effects require a fresh bounded human gate and an observed successor state", uuAapRefs: ["K2", "K3", "K4"] },
      { id: "MC-K7", statement: "interaction adaptation cannot diagnose, score or reduce human authority", uuAapRefs: ["K9"] },
      { id: "MC-K8", statement: "material correction creates a versioned successor and preserves provenance", uuAapRefs: ["K8"] },
    ],
    continuityContract: {
      model: "explicit-user-checkpoint",
      requiredFields: ["purpose", "nextStep", "completionEvidence", "stopCondition", "reviewOn"],
      allowedModes: ["active", "paused"],
      hiddenScoring: false,
      medicalInference: false,
      psychologicalInference: false,
      authorityEffect: "none",
      externalActionAuthorized: false,
    },
    extensionPolicy: {
      slots: ["observation_adapter", "decision_lens", "interface_module", "audit_export_profile", "bounded_action_executor"],
      requirements: ["preserve_fixed_invariants", "declare_data_flow", "declare_authority_effect", "version_material_changes", "add_deterministic_tests"],
      unlistedCapability: "requires-fresh-attributable-authorization",
      wholeBranchAdoptionRequired: false,
      externalExecutionEnabledByExtension: false,
    },
    nonEffects: {
      canonicalUuAapStatusCreated: false,
      yandexEndorsementCreated: false,
      externalExecutionAuthorized: false,
      businessOutcomeGuaranteed: false,
    },
    revisionPolicy: {
      silentMutationAllowed: false,
      materialChangeRequiresSuccessor: true,
      historicalCorePreserved: true,
    },
    integrity: {
      algorithm: "SHA-256",
      scope: "canonical JSON with integrity.digest set to null",
      digest: "8e80dda9183e86885952347826922eafe131a7ec274593d90ef94b6da0008169",
    },
  };

  const DEFAULT_CONTINUITY = Object.freeze({
    documentType: "marketcloser.continuity-checkpoint",
    schemaVersion: "1.0",
    revision: 0,
    supersedesRevision: null,
    createdAt: null,
    updatedAt: null,
    mode: "active",
    purpose: "",
    nextStep: "",
    completionEvidence: "",
    stopCondition: "",
    reviewOn: "",
    authorityEffect: "none",
    externalActionAuthorized: false,
  });

  const clean = (value, limit) => String(value || "").trim().replace(/\s+/gu, " ").slice(0, limit);

  function dateOnly(value) {
    const candidate = String(value || "");
    if (!/^\d{4}-\d{2}-\d{2}$/u.test(candidate)) return "";
    const parsed = new Date(`${candidate}T00:00:00Z`);
    return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== candidate ? "" : candidate;
  }

  function normalizeContinuity(raw = {}) {
    const revision = Number.isInteger(Number(raw.revision)) && Number(raw.revision) >= 0 ? Number(raw.revision) : 0;
    const supersedes = raw.supersedesRevision === null || raw.supersedesRevision === undefined ? null : Number(raw.supersedesRevision);
    return {
      documentType: "marketcloser.continuity-checkpoint",
      schemaVersion: "1.0",
      revision,
      supersedesRevision: Number.isInteger(supersedes) && supersedes >= 0 ? supersedes : null,
      createdAt: raw.createdAt || null,
      updatedAt: raw.updatedAt || null,
      mode: raw.mode === "paused" ? "paused" : "active",
      purpose: clean(raw.purpose, 600),
      nextStep: clean(raw.nextStep, 360),
      completionEvidence: clean(raw.completionEvidence, 360),
      stopCondition: clean(raw.stopCondition, 360),
      reviewOn: dateOnly(raw.reviewOn),
      authorityEffect: "none",
      externalActionAuthorized: false,
    };
  }

  function assessContinuity(raw = {}, observedAt = new Date().toISOString()) {
    const checkpoint = normalizeContinuity(raw);
    if (checkpoint.mode === "paused") {
      return {
        state: "paused",
        labelRu: "Пауза сохранена",
        issues: [],
        allowedEffect: "honor-explicit-pause",
        authorityEffect: "none",
        externalActionAuthorized: false,
        hiddenScoreUsed: false,
      };
    }
    const issues = [];
    if (!checkpoint.purpose) issues.push("purpose_missing");
    if (!checkpoint.nextStep) issues.push("next_step_missing");
    if (!checkpoint.completionEvidence) issues.push("completion_evidence_missing");
    if (!checkpoint.stopCondition) issues.push("stop_condition_missing");
    if (!checkpoint.reviewOn) issues.push("review_date_missing");
    const today = dateOnly(String(observedAt).slice(0, 10));
    if (checkpoint.reviewOn && today && checkpoint.reviewOn < today) issues.push("checkpoint_stale");
    const stale = issues.includes("checkpoint_stale");
    const state = stale ? "stale" : issues.length ? "incomplete" : "supported";
    return {
      state,
      labelRu: state === "supported" ? "Опора зафиксирована" : state === "stale" ? "Нужно пересмотреть" : "Нужны уточнения",
      issues,
      allowedEffect: stale ? "suggest-checkpoint" : issues.length ? "request-explicit-input" : "show-next-step",
      authorityEffect: "none",
      externalActionAuthorized: false,
      hiddenScoreUsed: false,
    };
  }

  function createSuccessor(previous = DEFAULT_CONTINUITY, updates = {}, now = new Date().toISOString()) {
    const predecessor = normalizeContinuity(previous);
    const next = normalizeContinuity({ ...predecessor, ...updates });
    return {
      ...next,
      revision: predecessor.revision + 1,
      supersedesRevision: predecessor.revision || null,
      createdAt: predecessor.createdAt || now,
      updatedAt: now,
      authorityEffect: "none",
      externalActionAuthorized: false,
    };
  }

  function canonicalStringify(value) {
    if (Array.isArray(value)) return `[${value.map(canonicalStringify).join(",")}]`;
    if (value && typeof value === "object") {
      return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalStringify(value[key])}`).join(",")}}`;
    }
    return JSON.stringify(value);
  }

  return { CORE_CONTRACT, DEFAULT_CONTINUITY, normalizeContinuity, assessContinuity, createSuccessor, canonicalStringify };
});
