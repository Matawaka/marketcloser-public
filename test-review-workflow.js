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

  const response = workflow.createResponse({
    id: "response-test-1",
    parentReviewId: review.id,
    text: approved.normalizedText,
    status: "user_approved",
    evidenceRefs: [evidence.id],
    checklist: { caseChecked: true, noPersonalData: true, authorityChecked: true, toneChecked: true, platformPolicyChecked: true, currentReviewChecked: true },
  });
  assert.equal(response.externalPublicationAuthorized, false);
  assert.equal(response.externalPublicationObserved, false);
  review.responses.push(response);

  const event = workflow.createEvent("response_approved", {
    reviewId: review.id,
    operatorPhone: "+7 900 111-22-33",
  });
  const audit = workflow.buildAudit({
    reviews: [review],
    events: [event],
    profile: { need: "Написать owner@example.com", businessType: "food" },
    scenario: { businessName: "Секретное кафе", locality: "Точный адрес", platformLeadShare: 82 },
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
  assert.equal(audit.authority.legalNoticeVersion, "2026-08-26.v4");
  assert.equal(audit.cases[0].responses[0].checklist.platformPolicyChecked, true);

  const finalized = await workflow.finalizeAudit(audit);
  assert.match(finalized.integrity.digest, /^[a-f0-9]{64}$/u);

  const metadata = workflow.buildAudit({ reviews: [review], events: [event], exportMode: "metadata" });
  assert.equal("reviewText" in metadata.cases[0], false);
  assert.equal("text" in metadata.cases[0].responses[0], false);
  assert.deepEqual(metadata.events[0].payload.keys.sort(), ["operatorPhone", "reviewId"]);

  console.log("review workflow tests: ok");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
