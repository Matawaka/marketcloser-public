(function attachAdaptationCore(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.MarketCloserAdaptationCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function buildAdaptationCore() {
  "use strict";

  const MODULES = Object.freeze({
    dependency: { label: "Зависимость", short: "Каналы", safeOrder: 2 },
    economics: { label: "Экономика", short: "Деньги", safeOrder: 1 },
    reviews: { label: "Отзывы", short: "Отзывы", safeOrder: 3 },
    evidence: { label: "Доказательства", short: "Данные", safeOrder: 4 },
  });

  const DEFAULT_PROFILE = Object.freeze({
    version: 1,
    businessType: "local-service",
    horizon: "30-days",
    need: "Сохранить денежный поток и вовремя увидеть зависимость от одного канала.",
    modules: ["economics", "dependency", "reviews", "evidence"],
    createdBy: "standard-profile",
  });

  const FOCUS_RULES = Object.freeze([
    {
      id: "economics",
      words: ["деньг", "денеж", "касс", "прибыл", "выруч", "бюджет", "расход", "окуп", "romi", "рентаб", "лид", "продаж"],
      summary: "Сначала отделяем платформенные события от денег в кассе.",
    },
    {
      id: "reviews",
      words: ["отзыв", "рейтинг", "репутац", "жалоб", "клиент", "негатив", "ответ"],
      summary: "Сначала разбираем репутационную очередь и проверяем кейсы.",
    },
    {
      id: "dependency",
      words: ["завис", "яндекс", "канал", "диверсиф", "2гис", "локаль", "конкур", "монопол"],
      summary: "Сначала проверяем, переживёт ли бизнес остановку одного канала.",
    },
    {
      id: "evidence",
      words: ["данн", "доказ", "атрибуц", "crm", "аналит", "понять", "провер", "источник"],
      summary: "Сначала выясняем, каким цифрам вообще можно доверять в этом решении.",
    },
  ]);

  function cleanProfile(raw = {}) {
    const knownModules = Array.isArray(raw.modules)
      ? raw.modules.filter((id) => MODULES[id])
      : [...DEFAULT_PROFILE.modules];
    return {
      version: 1,
      businessType: String(raw.businessType || DEFAULT_PROFILE.businessType),
      horizon: String(raw.horizon || DEFAULT_PROFILE.horizon),
      need: String(raw.need || DEFAULT_PROFILE.need).trim().slice(0, 600),
      modules: knownModules.length ? [...new Set(knownModules)] : ["economics", "dependency"],
      createdBy: String(raw.createdBy || "user"),
    };
  }

  function inferFocus(need, enabledModules = DEFAULT_PROFILE.modules) {
    const text = String(need || "").toLocaleLowerCase("ru-RU");
    const enabled = new Set(enabledModules.filter((id) => MODULES[id]));
    const scored = FOCUS_RULES.map((rule) => ({
      ...rule,
      score: rule.words.reduce((sum, word) => sum + (text.includes(word) ? 1 : 0), 0),
    })).filter((item) => enabled.has(item.id));
    scored.sort((a, b) => b.score - a.score || MODULES[a.id].safeOrder - MODULES[b.id].safeOrder);
    const primary = scored[0] || FOCUS_RULES.find((item) => item.id === "economics");
    const orderedModules = [
      ...scored.map((item) => item.id),
      ...[...enabled].filter((id) => !scored.some((item) => item.id === id)),
    ];
    return {
      primary: primary.id,
      primaryLabel: MODULES[primary.id].label,
      summary: primary.score > 0 ? primary.summary : "Стандартный профиль: начинаем с денежного потока, затем проверяем зависимость и качество данных.",
      orderedModules,
      matchedSignals: scored.filter((item) => item.score > 0).map((item) => ({ id: item.id, score: item.score })),
      lockedModules: ["responsibility", "action-gates"],
    };
  }

  function buildProfile(raw = {}) {
    const profile = cleanProfile(raw);
    return { ...profile, focus: inferFocus(profile.need, profile.modules) };
  }

  return { MODULES, DEFAULT_PROFILE, cleanProfile, inferFocus, buildProfile };
});
