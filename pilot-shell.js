(function initPilotShell() {
  "use strict";

  const core = window.MarketCloserAdaptationCore;
  const PROFILE_KEY = "marketcloser.profile.v1";
  const DIRECT_REQUEST_KEY = "marketcloser.direct-request.v1";
  const $ = (selector, parent = document) => parent.querySelector(selector);
  const $$ = (selector, parent = document) => [...parent.querySelectorAll(selector)];
  let installPrompt = null;

  function readStored(key, fallback) {
    try {
      return JSON.parse(localStorage.getItem(key)) || fallback;
    } catch (_error) {
      return fallback;
    }
  }

  function store(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  function renderProfile(rawProfile) {
    const profile = core.buildProfile(rawProfile);
    const focus = profile.focus;
    $("#owner-need").textContent = profile.need;
    $("#focus-label").textContent = focus.primaryLabel;
    $("#focus-summary").textContent = focus.summary;
    $("#profile-mode").textContent = profile.createdBy === "standard-profile" ? "Стандартный профиль" : "Личный профиль";
    $("#focus-chips").innerHTML = focus.orderedModules.map((id, index) =>
      `<span class="focus-chip ${index === 0 ? "primary" : ""}">${core.MODULES[id].short}</span>`
    ).join("");

    const priority = new Map(focus.orderedModules.map((id, index) => [id, index + 1]));
    $$('[data-adaptive-module]').forEach((element) => {
      const id = element.dataset.adaptiveModule;
      const enabled = profile.modules.includes(id);
      element.classList.toggle("user-hidden", !enabled);
      if (priority.has(id)) element.style.order = priority.get(id);
    });
    $$('[data-profile-module]').forEach((input) => {
      input.checked = profile.modules.includes(input.value);
    });
    const form = $("#profile-form");
    form.elements.need.value = profile.need;
    form.elements.businessType.value = profile.businessType;
    form.elements.horizon.value = profile.horizon;
    document.documentElement.dataset.focus = focus.primary;
    return profile;
  }

  function currentProfile() {
    return core.buildProfile(readStored(PROFILE_KEY, core.DEFAULT_PROFILE));
  }

  function openProfileDialog() {
    renderProfile(currentProfile());
    $("#profile-dialog").showModal();
  }

  function updateOnlineState() {
    const online = navigator.onLine;
    $("#connection-state").textContent = online ? "Локально · сеть доступна" : "Локально · офлайн";
    $("#connection-dot").classList.toggle("offline", !online);
  }

  function renderDirectRequest() {
    const request = readStored(DIRECT_REQUEST_KEY, null);
    const status = $("#direct-status");
    if (!request) {
      status.textContent = "Не подключён";
      status.className = "integration-status disconnected";
      $("#direct-request-note").textContent = "OAuth, токены и статистика отсутствуют.";
      return;
    }
    status.textContent = "Запрос сохранён · не подключён";
    status.className = "integration-status requested";
    $("#direct-request-note").textContent = `Пользователь запросил подготовку ${request.scope === "reports" ? "read-only статистики" : "плана интеграции"}. Следующий шаг требует отдельного подключения.`;
  }

  function showInstallHelp() {
    const standalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone;
    $("#install-state").textContent = standalone ? "Приложение уже открыто отдельно от браузера." : "Установка сохраняет интерфейс на устройстве. Backend не требуется, но первое открытие и обновления получают статические файлы с HTTPS-хостинга.";
    $("#install-dialog").showModal();
  }

  $("#open-profile").addEventListener("click", openProfileDialog);
  $("#open-profile-secondary").addEventListener("click", openProfileDialog);
  $("#close-profile").addEventListener("click", () => $("#profile-dialog").close());
  $("#profile-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const profile = core.buildProfile({
      businessType: data.get("businessType"),
      horizon: data.get("horizon"),
      need: data.get("need"),
      modules: data.getAll("modules"),
      createdBy: "user",
    });
    store(PROFILE_KEY, profile);
    renderProfile(profile);
    $("#profile-dialog").close();
    $("#adaptive-brief").classList.add("saved-pulse");
    window.setTimeout(() => $("#adaptive-brief").classList.remove("saved-pulse"), 700);
  });
  $("#standard-profile").addEventListener("click", () => {
    store(PROFILE_KEY, core.DEFAULT_PROFILE);
    renderProfile(core.DEFAULT_PROFILE);
  });
  $$('[data-need-template]').forEach((button) => button.addEventListener("click", () => {
    $("#profile-form").elements.need.value = button.dataset.needTemplate;
  }));

  $("#open-direct-request").addEventListener("click", () => $("#direct-dialog").showModal());
  $("#close-direct-request").addEventListener("click", () => $("#direct-dialog").close());
  $("#direct-request-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (data.get("explicitRequest") !== "yes") return;
    store(DIRECT_REQUEST_KEY, {
      requestedAt: new Date().toISOString(),
      scope: data.get("scope"),
      externalActionAuthorized: false,
      oauthStarted: false,
    });
    renderDirectRequest();
    $("#direct-dialog").close();
  });

  $("#install-app").addEventListener("click", async () => {
    if (!installPrompt) {
      showInstallHelp();
      return;
    }
    await installPrompt.prompt();
    await installPrompt.userChoice;
    installPrompt = null;
  });
  $("#close-install").addEventListener("click", () => $("#install-dialog").close());
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installPrompt = event;
    $("#install-app").classList.add("install-ready");
  });
  window.addEventListener("appinstalled", () => {
    installPrompt = null;
    $("#install-app").textContent = "Установлено";
  });
  window.addEventListener("online", updateOnlineState);
  window.addEventListener("offline", updateOnlineState);

  $("#clear-local-profile").addEventListener("click", async () => {
    const confirmed = window.confirm("Удалить профиль, сценарий, добавленные отзывы, доказательства, версии ответов и журнал аудита с этого устройства? После перезагрузки останутся только вымышленные демонстрационные примеры.");
    if (!confirmed) return;
    [PROFILE_KEY, DIRECT_REQUEST_KEY, "marketcloser.scenario.v1", "marketcloser.review-cases.v2", "marketcloser.audit-events.v2"].forEach((key) => localStorage.removeItem(key));
    if ("caches" in window) {
      const keys = await caches.keys();
      await Promise.all(keys.filter((key) => key.startsWith("marketcloser-")).map((key) => caches.delete(key)));
    }
    window.location.reload();
  });

  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
    navigator.serviceWorker.register("./sw.js").catch(() => {
      $("#connection-state").textContent = "Локально · кэш недоступен";
    });
  }

  renderProfile(currentProfile());
  renderDirectRequest();
  updateOnlineState();
})();
