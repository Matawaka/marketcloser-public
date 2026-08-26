(function attachRussianTerminology(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.MarketCloserRussianTerminology = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function buildRussianTerminology() {
  "use strict";

  const TERMS = Object.freeze({
    state: Object.freeze({ canonical: "State", interface: "состояние", explanation: "состояние (State)", machine: "state" }),
    evidenceAnchor: Object.freeze({ canonical: "Evidence Anchor", interface: "опорный факт", explanation: "опорный факт (Evidence Anchor)", machine: "evidence_anchor" }),
    possibility: Object.freeze({ canonical: "Possibility", interface: "допустимая возможность", explanation: "допустимая возможность (Possibility)", machine: "possibility" }),
    intent: Object.freeze({ canonical: "Intent", interface: "намерение", explanation: "намерение (Intent)", machine: "intent" }),
    authority: Object.freeze({ canonical: "Authority", interface: "полномочие", explanation: "полномочие (Authority)", machine: "authority" }),
    responsibility: Object.freeze({ canonical: "Responsibility", interface: "ответственность", explanation: "ответственность (Responsibility)", machine: "responsibility" }),
    actionGate: Object.freeze({ canonical: "Action Gate", interface: "проверка перед действием", explanation: "проверка перед действием (Action Gate)", machine: "action_gate" }),
    outcome: Object.freeze({ canonical: "Outcome", interface: "наблюдаемый исход", explanation: "наблюдаемый исход (Outcome)", machine: "outcome" }),
    successorState: Object.freeze({ canonical: "Successor State", interface: "последующее состояние", explanation: "последующее состояние (Successor State)", machine: "successor_state" }),
    failClosed: Object.freeze({ canonical: "fail-closed", interface: "при сомнении — запрет", explanation: "отказ по умолчанию (fail-closed)", machine: "fail_closed" }),
    preActionEvidenceBundle: Object.freeze({ canonical: "pre-action evidence bundle", interface: "проверочный пакет перед действием", explanation: "проверочный пакет перед действием (pre-action evidence bundle)", machine: "pre_action_evidence_bundle" }),
    authorizeAdmission: Object.freeze({ canonical: "authorize-admission", interface: "повторная проверка перед действием", explanation: "повторная проверка перед действием (authorize-admission)", machine: "authorize_admission" }),
    oneShot: Object.freeze({ canonical: "one-shot", interface: "одноразовое разрешение", explanation: "одноразовое разрешение (one-shot)", machine: "one_shot" }),
    clipboardApi: Object.freeze({ canonical: "Clipboard API", interface: "системный буфер обмена", explanation: "системный интерфейс буфера обмена (Clipboard API)", machine: "clipboard.writeText" }),
    hashCommitment: Object.freeze({ canonical: "hash commitment", interface: "контрольная хэш-привязка", explanation: "контрольная хэш-привязка (hash commitment)", machine: "hash_commitment" }),
    appendOnly: Object.freeze({ canonical: "append-only", interface: "история только с добавлением", explanation: "история только с добавлением (append-only)", machine: "append_only" }),
    localFirst: Object.freeze({ canonical: "local-first", interface: "данные прежде всего на устройстве", explanation: "данные прежде всего на устройстве (local-first)", machine: "local_first" }),
    statelessBackend: Object.freeze({ canonical: "stateless backend", interface: "серверная часть без сохраняемого состояния", explanation: "серверная часть без сохраняемого состояния (stateless backend)", machine: "bounded-stateless" }),
    readOnly: Object.freeze({ canonical: "read-only", interface: "только чтение", explanation: "режим только чтения (read-only)", machine: "read_only" }),
  });

  const SURFACE_PRIORITY = Object.freeze({
    interface: ["interface"],
    explanation: ["explanation", "interface"],
    machine: ["machine", "canonical"],
    canonical: ["canonical"],
  });

  const FORBIDDEN_USER_SURFACE = Object.freeze([
    ["Action gate", "проверка перед действием"],
    ["Evidence ledger", "журнал оснований"],
    ["Append-only", "история только с добавлением"],
    ["Serverless", "без постоянно работающего сервера"],
    ["read-only", "только чтение"],
    ["stateless", "без сохраняемого состояния"],
    ["Backend", "серверная часть"],
    ["Live ·", "реальные данные ·"],
    ["T-inspired", "на основе UU-AAP/T"],
    ["MarketCloser pilot", "пилот MarketCloser"],
    ["Прокси", "Расчёт"],
    ["прокси", "расчёт"],
    ["Инкременталь", "Дополнительный эффект"],
    ["инкременталь", "дополнительный эффект"],
    ["CRM", "учёт клиентов"],
    ["операционной хрупкости", "зависимости"],
    ["рубеж допуска", "проверка перед действием"],
    ["доказательная опора", "опорный факт"],
    ["ROMI", "условная отдача на рекламу"],
    ["Стандартный профиль", "Базовая настройка"],
  ]);

  function selectTerm(id, { surface = "interface", firstUse = false } = {}) {
    const term = TERMS[id];
    if (!term) throw new Error(`Unknown terminology id: ${id}`);
    if (!SURFACE_PRIORITY[surface]) throw new Error(`Unknown terminology surface: ${surface}`);
    if (surface === "explanation" && !firstUse) return term.interface;
    for (const field of SURFACE_PRIORITY[surface]) {
      if (term[field]) return term[field];
    }
    return term.interface;
  }

  function lintUserSurface(text, source = "user-surface") {
    const value = String(text || "");
    const findings = [];
    for (const [forbidden, replacement] of FORBIDDEN_USER_SURFACE) {
      let offset = 0;
      while ((offset = value.indexOf(forbidden, offset)) !== -1) {
        const line = value.slice(0, offset).split(/\r?\n/u).length;
        findings.push({ source, line, forbidden, replacement });
        offset += forbidden.length;
      }
    }
    return findings;
  }

  return { TERMS, SURFACE_PRIORITY, FORBIDDEN_USER_SURFACE, selectTerm, lintUserSurface };
});
