"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const core = require("./project-core.js");

const jsonContract = JSON.parse(fs.readFileSync(path.join(__dirname, "project-core.json"), "utf8"));
assert.deepEqual(core.CORE_CONTRACT, jsonContract, "исполняемое и машинное представления ядра должны совпадать");
assert.equal(core.CORE_CONTRACT.coreVersion, "1.1.0");
assert.equal(core.CORE_CONTRACT.predecessor.coreVersion, "1.0.0");
assert.equal(core.CORE_CONTRACT.fixedInvariants.length, 12);
assert.equal(core.CORE_CONTRACT.normativeBasis.upstreamObservation.revision, "2782d086b794989e7a7d2093038d55927513beb9");
assert.equal(core.CORE_CONTRACT.applicationBoundary.rawReviewTransfer, false);
assert.equal(core.CORE_CONTRACT.applicationBoundary.businessPressureEpistemicWeight, false);
assert.equal(core.CORE_CONTRACT.applicationBoundary.protocolConformanceEstablished, false);
assert.equal(core.CORE_CONTRACT.applicationBoundary.externalEffectAvailable, false);
assert.equal(core.CORE_CONTRACT.continuityContract.hiddenScoring, false);
assert.equal(core.CORE_CONTRACT.continuityContract.authorityEffect, "none");
assert.equal(core.CORE_CONTRACT.extensionPolicy.unlistedCapability, "requires-fresh-attributable-authorization");
assert.equal(core.CORE_CONTRACT.extensionPolicy.externalExecutionEnabledByExtension, false);

const integrityInput = JSON.parse(JSON.stringify(jsonContract));
integrityInput.integrity.digest = null;
const digest = crypto.createHash("sha256").update(core.canonicalStringify(integrityInput)).digest("hex");
assert.equal(jsonContract.integrity.digest, digest, "контрольная сумма ядра должна соответствовать каноническому содержимому");

const incomplete = core.assessContinuity({}, "2026-08-26T10:00:00.000Z");
assert.equal(incomplete.state, "incomplete");
assert.equal(incomplete.hiddenScoreUsed, false);
assert.equal(core.normalizeContinuity({ reviewOn: "2026-02-31" }).reviewOn, "");

const checkpoint = core.createSuccessor({}, {
  purpose: "Не потерять управляемость бизнеса",
  nextStep: "Сверить расходы за семь дней",
  completionEvidence: "Есть выгрузка и запись источника",
  stopCondition: "Остановиться, если данные расходятся",
  reviewOn: "2026-08-30",
}, "2026-08-26T10:00:00.000Z");
assert.equal(checkpoint.revision, 1);
assert.equal(checkpoint.externalActionAuthorized, false);
assert.equal(core.assessContinuity(checkpoint, "2026-08-26T10:00:00.000Z").state, "supported");
assert.equal(core.assessContinuity(checkpoint, "2026-09-01T10:00:00.000Z").state, "stale");

const paused = core.createSuccessor(checkpoint, { mode: "paused" }, "2026-08-27T10:00:00.000Z");
const pausedAssessment = core.assessContinuity(paused, "2026-09-01T10:00:00.000Z");
assert.equal(pausedAssessment.state, "paused");
assert.equal(pausedAssessment.authorityEffect, "none");
assert.equal(paused.supersedesRevision, 1);

console.log("project core tests: ok");
