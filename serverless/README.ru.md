# Read-only маршрут Яндекс Директ

`yandex-direct-reports-worker.mjs` — минимальная stateless-функция для маршрута `/api/yandex-direct/reports` на том же HTTPS-origin, что и PWA.

Граница функции:

- принимает только `ACCOUNT_PERFORMANCE_REPORT` за период не более 90 дней;
- разрешает фиксированный набор агрегированных полей;
- не содержит методов записи Директа;
- передаёт OAuth-токен только в заголовке одного запроса и не сохраняет его;
- не выполняет фоновый опрос офлайн-отчёта;
- отклоняет другой origin через обязательную переменную `APP_ORIGIN`.

Хостинг всё равно может вести технические журналы. Перед живым подключением нужно проверить его настройки логирования, закрепить `APP_ORIGIN`, зарегистрировать OAuth-приложение Яндекса и получить одобрение заявки на Direct API. Публикация этой функции сама по себе не выдаёт приложению OAuth-токен и не разрешает работу с аккаунтом пользователя.

Для Timeweb добавлена оболочка `server.mjs`: она отдаёт PWA, предоставляет `/healthz`, ограничивает число параллельных отчётов и по умолчанию закрывает proxy через `YANDEX_DIRECT_PROXY_ENABLED=false`. Инструкция и точная конфигурация находятся в `TIMEWEB_STATELESS_MIGRATION.ru.md`.

Официальные основания:

- <https://yandex.ru/dev/direct/doc/ru/concepts/access>
- <https://yandex.ru/dev/direct/doc/ru/reports>
- <https://yandex.ru/dev/direct/doc/ru/headers>
- <https://yandex.ru/dev/direct/doc/ru/restrictions>
