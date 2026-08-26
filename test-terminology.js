"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const terminology = require("./terminology-core.js");

assert.equal(terminology.selectTerm("actionGate"), "проверка перед действием");
assert.equal(terminology.selectTerm("evidenceAnchor", { surface: "explanation", firstUse: true }), "опорный факт (Evidence Anchor)");
assert.equal(terminology.selectTerm("evidenceAnchor", { surface: "explanation" }), "опорный факт");
assert.equal(terminology.selectTerm("actionGate", { surface: "machine" }), "action_gate");
assert.match(terminology.selectTerm("statelessBackend"), /[а-яё]/iu);
assert.throws(() => terminology.selectTerm("missingTerm"), /Unknown terminology id/u);

// review-workflow-core.js also emits canonical machine audit fields, so its UI messages
// are covered by workflow assertions instead of the literal-only surface linter.
const surfaceFiles = [
  "index.html",
  "legal.html",
  "app.js",
  "decision-core.js",
  "adaptation-core.js",
  "pilot-shell.js",
  "project-core-adapter.js",
  "yandex-direct-core.js",
  "yandex-direct-adapter.js",
  "manifest.webmanifest",
];
const findings = surfaceFiles.flatMap((file) => terminology.lintUserSurface(fs.readFileSync(path.join(__dirname, file), "utf8"), file));
assert.deepEqual(findings, [], findings.map((item) => `${item.source}:${item.line}: ${item.forbidden} → ${item.replacement}`).join("\n"));

for (const protectedTerm of ["UU-AAP", "OAuth", "API", "SHA-256", "PWA", "JSON"]) {
  assert.equal(terminology.lintUserSurface(protectedTerm).length, 0);
}

console.log("russian terminology tests: ok");
