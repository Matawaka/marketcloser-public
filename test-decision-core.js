"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const core = require("./decision-core.js");
const adaptation = require("./adaptation-core.js");

const baseline = core.analyze(core.DEFAULT_INPUT);
assert.equal(baseline.input.businessName, "Кофейня у парка");
assert.ok(baseline.fragility >= 0 && baseline.fragility <= 100);
assert.equal(baseline.gates.find((gate) => gate.id === "auto-action").state, "blocked");
assert.ok(baseline.failureModes.length > 0);

const blindScale = core.analyze({
  ...core.DEFAULT_INPUT,
  directSpend: 100000,
  verifiedSales: 0,
  attributionEvidence: "unknown",
  financeEvidence: "unknown",
});
assert.equal(blindScale.metrics.economics.status, "no_verified_sales");
assert.equal(blindScale.gates.find((gate) => gate.id === "budget-scale").state, "blocked");
assert.ok(blindScale.fragility > baseline.fragility);

const resilient = core.analyze({
  ...core.DEFAULT_INPUT,
  platformLeadShare: 25,
  independentChannels: 4,
  reserveWeeks: 20,
  directSpend: 10000,
  verifiedSales: 50,
  grossProfitPerSale: 1000,
  rating: 4.8,
  negative90d: 0,
  unansweredNegative: 0,
  responseHours: 8,
  cardCompleteness: 100,
  dataAgeDays: 2,
  attributionEvidence: "verified",
  financeEvidence: "verified",
});
assert.ok(resilient.fragility < baseline.fragility);
assert.equal(resilient.evidence.coverage, 100);

const review = core.analyzeReview({ rating: 2, text: "Долго ждал заказ, график был неверным" });
assert.equal(review.epistemicStatus, "unverified_user_claim");
assert.ok(review.themes.includes("ожидание"));
assert.ok(review.themes.includes("режим работы"));

const record = core.buildDecisionRecord(baseline);
assert.equal(record.authority.external_action_authorized, false);
assert.equal(record.authority.review_publication_authorized, false);
assert.ok(record.unresolved.length >= 3);

const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, "manifest.json"), "utf8"));
assert.equal(manifest.protocol, "UU-AAP");
assert.equal(manifest.profile, "T");
assert.equal(manifest.verification.artifact_sha256, null);
const publicationAuthority = manifest.responsibility.find((entry) => entry.scope === "publication_authorization");
assert.equal(publicationAuthority.status, "accepted");
assert.match(publicationAuthority.limitations, /opt-in read-only Reports connector/i);
assert.match(publicationAuthority.limitations, /without a new user gate/i);
assert.match(publicationAuthority.limitations, /write access/i);

const demo = JSON.parse(fs.readFileSync(path.join(__dirname, "demo-case.json"), "utf8"));
assert.deepEqual(core.normalizeInput(demo), core.normalizeInput(core.DEFAULT_INPUT));

const standardProfile = adaptation.buildProfile(adaptation.DEFAULT_PROFILE);
assert.equal(standardProfile.focus.primary, "dependency");
assert.ok(standardProfile.focus.lockedModules.includes("responsibility"));

const reviewProfile = adaptation.buildProfile({
  need: "Хочу системно разбирать негативные отзывы и рейтинг",
  modules: ["economics", "reviews", "evidence"],
});
assert.equal(reviewProfile.focus.primary, "reviews");
assert.equal(reviewProfile.modules.includes("dependency"), false);

const emptyModules = adaptation.buildProfile({ need: "Новая задача", modules: [] });
assert.ok(emptyModules.modules.includes("economics"));
assert.ok(emptyModules.modules.includes("dependency"));

console.log("marketcloser decision core: all tests passed");
