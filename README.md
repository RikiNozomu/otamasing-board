# สนทนาม้าซิ่ง Board

A shared board for planning horse races, like a football coach's tactics board: many people draw on it at once. Plan: https://claude.ai/artifact/EpsZ8gpe4i6JxRm3MCTgRf

| Part | What |
| --- | --- |
| `apps/web` | Vite + React (tldraw from the board PR on). Built to `apps/web/dist`. |
| `apps/api` | NestJS: REST under `/api`, socket.io, cron jobs. In production it also serves `apps/web/dist`, so the site is one origin. |
| `packages/db` | Prisma schema and migrations (Postgres). |
| `packages/shared` | Types shared by web and api. |

## Run locally

Needs Node 22, a Postgres and a Redis.

```bash
npm install
cp apps/api/.env.example apps/api/.env   # then fill DATABASE_URL and REDIS_URL
DATABASE_URL=postgresql://... npm run db:deploy
npm run dev                              # api on :3000, web on :5173 (proxies /api and /socket.io)
```

## Tests

```bash
npm run lint && npm run typecheck && npm test
TEST_DATABASE_URL=postgresql://... TEST_REDIS_URL=redis://... npm run test:integration   # wipes that database
npm run build && E2E_DATABASE_URL=... E2E_REDIS_URL=... npm run test:e2e
```

Set `PW_CHROMIUM` to an installed Chromium if Playwright's own browser is not downloaded.

## Deploy (Railway)

One `app` service plus Postgres and Redis. Build `npm run build`, pre-deploy `npm run release`, start `npm start`, healthcheck `/api/health`. Variables: `DATABASE_URL`, `REDIS_URL`, `VITE_TLDRAW_LICENSE_KEY` (set in Railway, never in git).
