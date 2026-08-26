"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const terminology = require("./terminology-core.js");

assert.equal(terminology.selectTerm("actionGate"), "рубеж допуска к действию");
assert.equal(terminology.selectTerm("evidenceAnchor", { surface: "explanation", firstUse: true }), "доказательная опора (Evidence Anchor)");
assert.equal(terminology.selectTerm("evidenceAnchor", { surface: "explanation" }), "доказательная опора");
assert.equal(terminology.selectTerm("actionGate", { surface: "machine" }), "action_gate");
assert.match(terminology.selectTerm("statelessBackend"), /[а-яё]/iu);
assert.throws(() => terminology.selectTerm("missingTerm"), /Unknown terminology id/u);

const surfaceFiles = ["index.html", "legal.html", "app.js", "pilot-shell.js", "yandex-direct-adapter.js"];
const findings = surfaceFiles.flatMap((file) => terminology.lintUserSurface(fs.readFileSync(path.join(__dirname, file), "utf8"), file));
assert.deepEqual(findings, [], findings.map((item) => `${item.source}:${item.line}: ${item.forbidden} → ${item.replacement}`).join("\n"));

for (const protectedTerm of ["UU-AAP", "OAuth", "API", "SHA-256", "PWA", "JSON"]) {
  assert.equal(terminology.lintUserSurface(protectedTerm).length, 0);
}

console.log("russian terminology tests: ok");
