"use strict";

const assert = require("node:assert/strict");
const decisionCore = require("./decision-core.js");
const workflow = require("./review-workflow-core.js");

(async function testReviewWorkflow() {
  const review = workflow.ensureCase(decisionCore.analyzeReview({
    id: "review-test-1",
    date: "2026-08-25",
    rating: 2,
    text: "Ждал заказ. Позвоните +7 912 555-12-34 или напишите buyer@example.com.",
  }));

  const evidence = workflow.createEvidence({
    id: "evidence-test-1",
    type: "order_record",
    reference: "чек 123456789",
    finding: "supports",
    note: "В журнале зафиксировано ожидание 34 минуты.",
  });
  review.evidence.push(evidence);

  const proposed = workflow.proposeReply(review, review.evidence);
  assert.match(proposed, /нашли соответствующий случай/u);

  const notApproved = workflow.validateCandidate({
    text: proposed,
    evidence: review.evidence,
    checklist: { caseChecked: true },
  });
  assert.equal(notApproved.ready, false, "частичная проверка не должна разрешать одобрение");

  const approved = workflow.validateCandidate({
    text: proposed,
    evidence: review.evidence,
    checklist: { caseChecked: true, noPersonalData: true, authorityChecked: true, toneChecked: true, platformPolicyChecked: true, currentReviewChecked: true },
  });
  assert.equal(approved.ready, true);

  const policyRisk = workflow.validateCandidate({
    text: "ЭТО НЕВЕРОЯТНО!!!!! Подробности: https://example.test",
    evidence: review.evidence,
    checklist: { caseChecked: true, noPersonalData: true, authorityChecked: true, toneChecked: true, platformPolicyChecked: true, currentReviewChecked: true },
  });
  assert.equal(policyRisk.ready, false, "формальные риски модерации должны блокировать одобрение");
  assert.ok(policyRisk.issues.length >= 2);

  const preActionBundle = await workflow.createPreActionBundle({
    review,
    text: approved.normalizedText,
    evidenceRefs: [evidence.id],
    checklist: { caseChecked: true, noPersonalData: true, authorityChecked: true, toneChecked: true, platformPolicyChecked: true, currentReviewChecked: true },
    approvedAt: "2026-08-26T10:00:00.000Z",
  });
  assert.equal(await workflow.verifyAddressedDocument(preActionBundle), true);
  assert.equal(preActionBundle.authority.platformPublicationAuthorized, false);

  const response = workflow.createResponse({
    id: "response-test-1",
    parentReviewId: review.id,
    text: approved.normalizedText,
    status: "user_approved",
    evidenceRefs: [evidence.id],
    checklist: { caseChecked: true, noPersonalData: true, authorityChecked: true, toneChecked: true, platformPolicyChecked: true, currentReviewChecked: true },
    preActionBundle,
  });
  assert.equal(response.externalPublicationAuthorized, false);
  assert.equal(response.externalPublicationObserved, false);
  review.responses.push(response);

  const admission = await workflow.authorizeCopy({
    bundle: preActionBundle,
    review,
    response,
    explicitConfirmation: true,
    decidedAt: "2026-08-26T10:05:00.000Z",
  });
  assert.equal(admission.decision, "admissible");
  assert.equal(admission.permit.oneShot, true);
  assert.equal(admission.permit.authorityScope, "local_clipboard_copy_only");

  const changedReview = JSON.parse(JSON.stringify(review));
  changedReview.evidence.push(workflow.createEvidence({
    id: "evidence-test-2",
    createdAt: "2026-08-26T10:06:00.000Z",
    type: "shift_log",
    reference: "локальная запись",
    finding: "contradicts",
    note: "Добавлено после одобрения.",
  }));
  const changedAdmission = await workflow.authorizeCopy({
    bundle: preActionBundle,
    review: changedReview,
    response: changedReview.responses[0],
    explicitConfirmation: true,
    decidedAt: "2026-08-26T10:06:00.000Z",
  });
  assert.equal(changedAdmission.decision, "denied");
  assert.ok(changedAdmission.reasons.includes("state_or_evidence_changed"));

  const expiredAdmission = await workflow.authorizeCopy({
    bundle: preActionBundle,
    review,
    response,
    explicitConfirmation: true,
    decidedAt: "2026-08-26T10:16:00.000Z",
  });
  assert.equal(expiredAdmission.decision, "denied");
  assert.ok(expiredAdmission.reasons.includes("approval_horizon_expired"));

  const lifecycle = await workflow.closeCopyLifecycle({
    admission,
    executedAt: "2026-08-26T10:05:30.000Z",
    succeeded: true,
  });
  assert.equal(lifecycle.phases.execute.permitConsumed, true);
  assert.equal(lifecycle.phases.observe.platformPublicationObserved, false);
  assert.equal(lifecycle.phases.close.successorActionAuthorized, false);
  assert.equal(await workflow.verifyAddressedDocument(lifecycle), true);

  const copiedResponse = workflow.createResponse({
    id: "response-test-2",
    parentReviewId: review.id,
    text: response.text,
    status: "copied_for_manual_publication",
    evidenceRefs: response.evidenceRefs,
    checklist: response.checklist,
    copiedAt: "2026-08-26T10:05:30.000Z",
    supersedesResponseId: response.id,
    actionAdmission: admission,
    actionLifecycle: lifecycle,
  });
  review.responses.push(copiedResponse);

  const replayAdmission = await workflow.authorizeCopy({
    bundle: preActionBundle,
    review,
    response,
    explicitConfirmation: true,
    decidedAt: "2026-08-26T10:06:00.000Z",
  });
  assert.equal(replayAdmission.decision, "denied");
  assert.ok(replayAdmission.reasons.includes("response_is_not_current_successor"));

  const event = workflow.createEvent("response_approved", {
    reviewId: review.id,
    operatorPhone: "+7 900 111-22-33",
  });
  const audit = workflow.buildAudit({
    reviews: [review],
    events: [event],
    profile: { need: "Написать owner@example.com", businessType: "food" },
    scenario: { businessName: "Секретное кафе", locality: "Точный адрес", platformLeadShare: 82 },
    continuity: { revision: 2, mode: "active", purpose: "Продолжить owner@example.com", nextStep: "Сверить кассу", completionEvidence: "Есть запись", stopCondition: "При расхождении остановиться", reviewOn: "2026-08-30" },
    projectCore: require("./project-core.js").CORE_CONTRACT,
    exportMode: "redacted",
    developerNote: "Связь: dev@example.com",
  });

  assert.equal(audit.cases[0].evidence[0].reference, "[локальная ссылка скрыта]");
  assert.doesNotMatch(audit.cases[0].reviewText, /buyer@example\.com/u);
  assert.doesNotMatch(audit.events[0].payload.operatorPhone, /900/u);
  assert.equal(audit.userContext.scenario.businessName, "[локальный идентификатор скрыт]");
  assert.equal(audit.userContext.scenario.locality, "[локальный идентификатор скрыт]");
  assert.doesNotMatch(audit.developerFeedback, /dev@example\.com/u);
  assert.equal(audit.authority.automaticallyTransmitted, false);
  assert.equal(audit.authority.externalPublicationAuthorized, false);
  assert.equal(audit.authority.legalNoticeVersion, "2026-08-26.v5");
  assert.equal(audit.app.localFirst, true);
  assert.equal(audit.app.backendProfile, "bounded-stateless");
  assert.equal(audit.app.persistentServerState, false);
  assert.equal("serverless" in audit.app, false);
  assert.equal(audit.cases[0].responses[0].checklist.platformPolicyChecked, true);
  assert.equal(audit.schemaVersion, "0.4");
  assert.equal(audit.projectCore.coreVersion, "1.0.0");
  assert.match(audit.projectCore.digest, /^[a-f0-9]{64}$/u);
  assert.equal(audit.continuity.externalActionAuthorized, false);
  assert.doesNotMatch(audit.continuity.purpose, /owner@example\.com/u);
  assert.equal(audit.cases[0].responses[1].actionLifecycle.phases.close.successorState, "copied_not_published");

  const finalized = await workflow.finalizeAudit(audit);
  assert.match(finalized.integrity.digest, /^[a-f0-9]{64}$/u);
  assert.match(finalized.events[0].commitment.digest, /^[a-f0-9]{64}$/u);
  assert.equal(finalized.events[0].commitment.semanticsProven, false);

  const metadata = workflow.buildAudit({ reviews: [review], events: [event], exportMode: "metadata" });
  assert.equal("reviewText" in metadata.cases[0], false);
  assert.equal("text" in metadata.cases[0].responses[0], false);
  assert.deepEqual(metadata.events[0].payload.keys.sort(), ["operatorPhone", "reviewId"]);

  console.log("review workflow tests: ok");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
