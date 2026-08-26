(function attachDecisionCore(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.MarketCloserDecisionCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function buildDecisionCore() {
  "use strict";

  const clamp = (value, min = 0, max = 100) => Math.min(max, Math.max(min, value));
  const round = (value, digits = 0) => {
    const factor = 10 ** digits;
    return Math.round((value + Number.EPSILON) * factor) / factor;
  };
  const number = (value, fallback = 0) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  };

  const EVIDENCE_FACTORS = Object.freeze({
    verified: 1,
    partial: 0.58,
    assumed: 0.22,
    unknown: 0,
  });

  const EVIDENCE_LABELS = Object.freeze({
    verified: "сверено с первичным учётом",
    partial: "частично подтверждено",
    assumed: "оценка владельца",
    unknown: "происхождение неизвестно",
  });

  const DEFAULT_INPUT = Object.freeze({
    businessName: "Кофейня у парка",
    locality: "Екатеринбург · радиус 2 км",
    category: "кофейня",
    platformLeadShare: 68,
    independentChannels: 1,
    reserveWeeks: 5,
    directSpend: 48000,
    directLeads: 96,
    verifiedSales: 31,
    grossProfitPerSale: 720,
    rating: 4.3,
    reviewCount: 186,
    negative90d: 9,
    unansweredNegative: 4,
    responseHours: 46,
    cardCompleteness: 78,
    dataAgeDays: 18,
    attributionEvidence: "partial",
    financeEvidence: "partial",
    reviewEvidence: "verified",
  });

  function normalizeInput(raw = {}) {
    const source = { ...DEFAULT_INPUT, ...raw };
    return {
      businessName: String(source.businessName || DEFAULT_INPUT.businessName).trim(),
      locality: String(source.locality || DEFAULT_INPUT.locality).trim(),
      category: String(source.category || DEFAULT_INPUT.category).trim(),
      platformLeadShare: clamp(number(source.platformLeadShare, 0)),
      independentChannels: clamp(number(source.independentChannels, 0), 0, 6),
      reserveWeeks: clamp(number(source.reserveWeeks, 0), 0, 52),
      directSpend: clamp(number(source.directSpend, 0), 0, 1_000_000_000),
      directLeads: clamp(number(source.directLeads, 0), 0, 1_000_000_000),
      verifiedSales: clamp(number(source.verifiedSales, 0), 0, 1_000_000_000),
      grossProfitPerSale: clamp(number(source.grossProfitPerSale, 0), 0, 1_000_000_000),
      rating: clamp(number(source.rating, 0), 0, 5),
      reviewCount: clamp(number(source.reviewCount, 0), 0, 1_000_000_000),
      negative90d: clamp(number(source.negative90d, 0), 0, 1_000_000),
      unansweredNegative: clamp(number(source.unansweredNegative, 0), 0, 1_000_000),
      responseHours: clamp(number(source.responseHours, 0), 0, 8_760),
      cardCompleteness: clamp(number(source.cardCompleteness, 0)),
      dataAgeDays: clamp(number(source.dataAgeDays, 0), 0, 3_650),
      attributionEvidence: EVIDENCE_FACTORS[source.attributionEvidence] === undefined ? "unknown" : source.attributionEvidence,
      financeEvidence: EVIDENCE_FACTORS[source.financeEvidence] === undefined ? "unknown" : source.financeEvidence,
      reviewEvidence: EVIDENCE_FACTORS[source.reviewEvidence] === undefined ? "unknown" : source.reviewEvidence,
    };
  }

  function evidenceCoverage(input) {
    const weighted = [
      [input.attributionEvidence, 0.4],
      [input.financeEvidence, 0.35],
      [input.reviewEvidence, 0.25],
    ].reduce((sum, [status, weight]) => sum + EVIDENCE_FACTORS[status] * weight, 0);
    const freshness = input.dataAgeDays <= 7 ? 1 : input.dataAgeDays <= 30 ? 0.86 : input.dataAgeDays <= 60 ? 0.56 : 0.25;
    return round(weighted * freshness * 100);
  }

  function platformRisk(input) {
    const redundancyPenalty = clamp((3 - Math.min(input.independentChannels, 3)) * 7, 0, 21);
    return round(clamp(input.platformLeadShare * 0.9 + redundancyPenalty));
  }

  function reserveRisk(input) {
    if (input.reserveWeeks <= 0) return 100;
    if (input.reserveWeeks >= 16) return 12;
    return round(clamp(100 - input.reserveWeeks * 5.5));
  }

  function reviewRisk(input) {
    const ratingPenalty = clamp((4.7 - input.rating) * 31, 0, 70);
    const negativePenalty = clamp(input.negative90d * 3.2, 0, 28);
    const unansweredShare = input.negative90d > 0 ? input.unansweredNegative / input.negative90d : 0;
    const unansweredPenalty = clamp(unansweredShare * 28, 0, 28);
    const latencyPenalty = input.responseHours <= 24 ? 0 : clamp((input.responseHours - 24) / 3, 0, 18);
    const completenessPenalty = clamp((85 - input.cardCompleteness) * 0.45, 0, 25);
    return round(clamp(ratingPenalty * 0.38 + negativePenalty * 0.2 + unansweredPenalty * 0.2 + latencyPenalty * 0.12 + completenessPenalty * 0.1));
  }

  function economics(input) {
    const costPerLead = input.directLeads > 0 ? input.directSpend / input.directLeads : null;
    const costPerSale = input.verifiedSales > 0 ? input.directSpend / input.verifiedSales : null;
    const grossProfit = input.verifiedSales * input.grossProfitPerSale;
    const romi = input.directSpend > 0 ? ((grossProfit - input.directSpend) / input.directSpend) * 100 : null;
    let risk = 35;
    let status = "not_observed";
    if (input.directSpend === 0) {
      risk = 30;
      status = "no_spend";
    } else if (input.verifiedSales === 0) {
      risk = 100;
      status = "no_verified_sales";
    } else if (romi < -20) {
      risk = 94;
      status = "loss";
    } else if (romi < 0) {
      risk = 78;
      status = "negative";
    } else if (romi < 30) {
      risk = 58;
      status = "thin_margin";
    } else {
      risk = 26;
      status = "positive_proxy";
    }
    return {
      costPerLead: costPerLead === null ? null : round(costPerLead),
      costPerSale: costPerSale === null ? null : round(costPerSale),
      grossProfit: round(grossProfit),
      romi: romi === null ? null : round(romi),
      risk,
      status,
      caveat: "Расчёт использует только введённые продажи и валовую прибыль. Он не показывает, сколько продаж появилось именно благодаря рекламе.",
    };
  }

  function riskBand(score) {
    if (score >= 75) return { id: "critical", label: "Критический", tone: "danger" };
    if (score >= 58) return { id: "high", label: "Высокий", tone: "danger" };
    if (score >= 40) return { id: "fragile", label: "Хрупкий", tone: "warning" };
    return { id: "controlled", label: "Пока контролируемый", tone: "safe" };
  }

  function buildGates(input, metrics) {
    const gates = [];
    const scaleBlocked = metrics.evidence < 55 || metrics.economics.status === "no_verified_sales" || (metrics.economics.romi !== null && metrics.economics.romi < 0);
    gates.push({
      id: "budget-scale",
      action: "Увеличить рекламный бюджет",
      state: scaleBlocked ? "blocked" : "human_review",
      reason: scaleBlocked
        ? "Недостаточно подтверждённой атрибуции либо экономика уже отрицательна. Масштабирование умножит ошибку."
        : "Расчёт не отделяет эффект рекламы от других причин. Допустим только небольшой тест после решения владельца.",
      authority: "Владелец бизнеса",
    });
    gates.push({
      id: "review-reply",
      action: "Опубликовать ответ на отзыв",
      state: "human_review",
      reason: "Черновик может ошибочно признать вину, раскрыть персональные данные или пообещать то, что бизнес не выполнит.",
      authority: "Владелец карточки / уполномоченный сотрудник",
    });
    gates.push({
      id: "review-complaint",
      action: "Пожаловаться на отзыв",
      state: "human_review",
      reason: "Негативность сама по себе не является нарушением правил. Нужна конкретная проверяемая причина жалобы.",
      authority: "Владелец карточки; решение о модерации — Яндекс",
    });
    gates.push({
      id: "auto-action",
      action: "Автоматически менять кампанию или карточку",
      state: "blocked",
      reason: "У прототипа нет полномочия на внешнее действие; свежесть данных и условия платформы могут измениться.",
      authority: "Никто — новый явный акт разрешения обязателен",
    });
    return gates;
  }

  function buildFailureModes(input, metrics) {
    const modes = [];
    if (metrics.platform >= 70) {
      modes.push({
        severity: "critical",
        title: "Один алгоритмический вход держит кассу",
        detail: `${round(input.platformLeadShare)}% отслеживаемых обращений приписаны Яндексу, а независимых каналов — ${round(input.independentChannels)}. Изменение ранжирования, тарифа или карточки ударит раньше, чем появится объяснение.`,
        boundary: "Яндекс управляет показом; бизнес несёт последствия зависимости.",
      });
    }
    if (input.reserveWeeks < 8) {
      modes.push({
        severity: input.reserveWeeks < 4 ? "critical" : "warning",
        title: "На проверку гипотез почти нет времени",
        detail: `Резерв — ${round(input.reserveWeeks, 1)} нед. Локальный канал может просесть быстрее, чем накопится статистически полезная выборка.`,
        boundary: "Финансовый резерв контролирует бизнес, не рекламная платформа.",
      });
    }
    if (metrics.evidence < 55) {
      modes.push({
        severity: "critical",
        title: "Отчёт выглядит точнее, чем исходные данные",
        detail: `Покрытие доказательствами — ${metrics.evidence}%. Платформенные клики и маршруты не равны оплаченным продажам.`,
        boundary: "Яндекс наблюдает события платформы; прибыль подтверждает внутренний учёт бизнеса.",
      });
    }
    if (metrics.review >= 45 || input.unansweredNegative > 0) {
      modes.push({
        severity: metrics.review >= 60 ? "critical" : "warning",
        title: "Репутационная очередь уже копится",
        detail: `${round(input.unansweredNegative)} негативных отзывов без ответа, медианная задержка по оценке — ${round(input.responseHours)} ч. Удалить неудобный отзыв владелец сам не может.`,
        boundary: "Автор создаёт утверждение, Яндекс модерирует, бизнес может отвечать и жаловаться — но не переписывать историю клиента.",
      });
    }
    if (!modes.length) {
      modes.push({
        severity: "info",
        title: "Очевидной аварии не видно — это не доказательство устойчивости",
        detail: "Слабые сигналы могут находиться вне Яндекса, кассы и выбранного окна наблюдения.",
        boundary: "Отсутствие наблюдаемого сбоя не переносит ответственность на помощника.",
      });
    }
    return modes;
  }

  function buildActions(input, metrics) {
    const actions = [];
    if (metrics.evidence < 72 || input.attributionEvidence !== "verified") {
      actions.push({
        priority: 1,
        title: "Свести 20 последних обращений до оплаты",
        owner: "Владелец или сотрудник, ведущий учёт клиентов",
        horizon: "48 часов",
        cost: "низкий",
        success: "Источник, чек и валовая прибыль подтверждены минимум для 16 из 20 обращений.",
        stop: "Если источник заполняется со слов клиента задним числом — считать тест недостоверным.",
        reversible: true,
      });
    }
    if (input.unansweredNegative > 0) {
      actions.push({
        priority: actions.length + 1,
        title: "Разобрать очередь негативных отзывов",
        owner: "Уполномоченный сотрудник",
        horizon: "24 часа",
        cost: "низкий",
        success: "Каждый кейс привязан к заказу либо помечен как непроверяемый; ответы одобрены человеком.",
        stop: "Не признавать нарушение и не публиковать персональные данные без проверки.",
        reversible: false,
      });
    }
    if (metrics.platform >= 58) {
      actions.push({
        priority: actions.length + 1,
        title: "Запустить один независимый локальный канал",
        owner: "Владелец бизнеса",
        horizon: "14 дней",
        cost: "ограничить заранее",
        success: "Не менее 10 подтверждённых обращений через 2ГИС, собственную базу, партнёрство или локальное сообщество.",
        stop: "Остановить при стоимости подтверждённой продажи выше валовой прибыли.",
        reversible: true,
      });
    }
    actions.push({
      priority: actions.length + 1,
      title: "Зафиксировать контрольную точку",
      owner: "Владелец бизнеса",
      horizon: "7 дней",
      cost: "нулевой",
      success: "Сохранены исходные метрики, решение, лимит потерь и дата повторного наблюдения.",
      stop: "Не переносить старое разрешение на следующий цикл без свежих данных.",
      reversible: true,
    });
    return actions.slice(0, 4);
  }

  function analyze(raw) {
    const input = normalizeInput(raw);
    const economicsResult = economics(input);
    const metrics = {
      platform: platformRisk(input),
      reserve: reserveRisk(input),
      review: reviewRisk(input),
      evidence: evidenceCoverage(input),
      economics: economicsResult,
    };
    const fragility = round(clamp(
      metrics.platform * 0.34 +
      metrics.reserve * 0.24 +
      economicsResult.risk * 0.18 +
      metrics.review * 0.16 +
      (100 - metrics.evidence) * 0.08
    ));
    const band = riskBand(fragility);
    const badNews = metrics.platform >= 70
      ? "Главная угроза не в одном плохом отзыве. Бизнес слишком зависит от платформы, правила и показатели которой контролирует другая сторона."
      : metrics.evidence < 55
        ? "Цифры пока создают иллюзию контроля. Связь между платформенным событием, продажей и прибылью подтверждена слишком слабо."
        : economicsResult.romi !== null && economicsResult.romi < 0
          ? "Продвижение по введённой валовой прибыли убыточно. Красивые клики не компенсируют отрицательную экономику."
          : "Немедленной аварии не видно, но запас прочности ограничен и может исчезнуть после одного внешнего изменения.";

    const output = {
      input,
      generatedAt: new Date().toISOString(),
      scope: "Риск зависимости локального бизнеса по введённым данным; не оценка качества бизнеса и не прогноз банкротства.",
      fragility,
      band,
      badNews,
      metrics,
      evidence: {
        coverage: metrics.evidence,
        statuses: {
          attribution: EVIDENCE_LABELS[input.attributionEvidence],
          finance: EVIDENCE_LABELS[input.financeEvidence],
          reviews: EVIDENCE_LABELS[input.reviewEvidence],
        },
        stale: input.dataAgeDays > 30,
      },
    };
    output.gates = buildGates(input, output.metrics);
    output.failureModes = buildFailureModes(input, output.metrics);
    output.actions = buildActions(input, output.metrics);
    return output;
  }

  const REVIEW_THEMES = Object.freeze([
    { id: "wait", label: "ожидание", words: ["долго", "ждал", "ждала", "очеред", "медленно", "задерж"] },
    { id: "schedule", label: "режим работы", words: ["закрыт", "закрыто", "график", "режим", "не работает"] },
    { id: "service", label: "сервис", words: ["груб", "хам", "персонал", "сотрудник", "обслуж"] },
    { id: "price", label: "цена", words: ["дорого", "цена", "стоим", "переплат"] },
    { id: "quality", label: "качество", words: ["невкус", "слом", "брак", "качест", "холодн"] },
  ]);

  function analyzeReview(review = {}) {
    const text = String(review.text || "").trim();
    const lower = text.toLocaleLowerCase("ru-RU");
    const rating = clamp(number(review.rating, 0), 1, 5);
    const themes = REVIEW_THEMES.filter((theme) => theme.words.some((word) => lower.includes(word))).map((theme) => theme.label);
    const severity = rating <= 2 ? "critical" : rating === 3 ? "warning" : "info";
    const verification = /чек|заказ|время|дата|смен|номер/.test(lower) ? "possible" : "weak";
    const replyDraft = rating <= 3
      ? "Спасибо, что описали ситуацию. Нам нужно проверить конкретный визит, прежде чем делать вывод. Напишите, пожалуйста, дату и примерное время обращения по контактам из карточки. Не публикуйте здесь номер заказа или другие личные данные."
      : "Спасибо за обратную связь. Зафиксировали отмеченные детали и передадим команде."
    return {
      id: String(review.id || `review-${Date.now()}`),
      date: String(review.date || new Date().toISOString().slice(0, 10)),
      rating,
      text,
      themes: themes.length ? themes : ["без классификации"],
      severity,
      verification,
      replyDraft,
      epistemicStatus: "unverified_user_claim",
      authority: "Черновик — помощник; публикация — только владелец карточки",
    };
  }

  function buildDecisionRecord(result) {
    return {
      record_type: "marketcloser.local-marketing-decision",
      version: "0.1",
      created_at: result.generatedAt,
      business_scope: {
        name: result.input.businessName,
        locality: result.input.locality,
        category: result.input.category,
      },
      observation: result.input,
      evidence: result.evidence,
      assessment: {
        fragility_risk: result.fragility,
        band: result.band.id,
        scope: result.scope,
        failure_modes: result.failureModes,
      },
      action_gates: result.gates,
      proposed_actions: result.actions,
      authority: {
        recommendation_generated_by: "rule-based prototype",
        external_action_authorized: false,
        budget_change_authorized: false,
        review_publication_authorized: false,
        required_human_role: "business owner or explicitly authorized operator",
      },
      unresolved: [
        "Не доказано, сколько продаж появилось именно благодаря рекламе.",
        "Алгоритмы ранжирования и модерации платформы не наблюдаемы прототипом.",
        "Рыночная доля платформы в конкретной локальности не установлена.",
      ],
    };
  }

  return {
    DEFAULT_INPUT,
    EVIDENCE_LABELS,
    analyze,
    analyzeReview,
    buildDecisionRecord,
    normalizeInput,
  };
});
