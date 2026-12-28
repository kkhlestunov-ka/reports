# Cloudflare Worker для запуска автообновления ликвидности

Внешний планировщик на Cloudflare Workers (Free): по cron вызывает GitHub API
`workflow_dispatch` для `.github/workflows/update-liquidity.yml`. Scheduled-запуски
GitHub Actions часто задерживаются на часы; `workflow_dispatch` стартует почти сразу.

## 1. Токен GitHub

1. Открыть https://github.com/settings/personal-access-tokens/new (Fine-grained token).
2. Token name: `cloudflare-liquidity-dispatch`; срок — по желанию (например, 1 год).
3. Repository access: **Only select repositories** → `kkhlestunov-ka/reports`.
4. Repository permissions → **Actions: Read and write** (Metadata: Read подтянется само).
5. Generate token и скопировать `github_pat_...` (показывается один раз).

## 2. Worker в Cloudflare

1. Войти в https://dash.cloudflare.com (план Free, карта не нужна).
2. Workers & Pages → Create application → Create Worker (имя, например `reports-liquidity-cron`) → Deploy.
3. Edit code → вставить содержимое `liquidity-dispatch.js` → Deploy.
4. Settings → Variables and Secrets → Add:
   - Secret `GITHUB_TOKEN` — вставленный PAT;
   - (необязательно) Secret `DISPATCH_KEY` — любая длинная строка для ручной проверки.
5. Settings → Triggers → Cron triggers → Add: `0 * * * 1-5` (UTC, каждый час в :00 по будням; смещение МСК — ровно +3 ч, поэтому в Москве это тоже :00).

## 3. Проверка

- Ручной запуск: открыть `https://<worker>.workers.dev/?key=<DISPATCH_KEY>` — ответ
  `{"ok":true,"status":204}`; в GitHub → Actions → Update liquidity dashboard появляется
  запуск с event `workflow_dispatch` (он же пересобирает дэш, если у ЦБ новые данные).
- Либо просто дождаться ближайшего часа и посмотреть запуски в Actions.

Лимиты Free-плана Cloudflare: 100 000 запросов/день, 5 Cron Triggers на аккаунт,
10 мс CPU на запуск — воркеру этого с запасом (один исходящий запрос в час).
