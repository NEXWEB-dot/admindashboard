# ANRAF orders history dashboard

Dashboard: https://nexweb-dot.github.io/admindashboard/
Private API: https://anrafstudiobackend.pages.dev/api/admin/

A passwordless orders-history dashboard backed by Cloudflare Pages / D1 (`NEXWEB-dot/anrafstudiobackend`).
Protection is handled outside the UI via **Cloudflare Access** on remote deployments or **local-only** execution (`http://127.0.0.1` / `http://localhost`).

## Features

- Direct passwordless Orders History table (no login modal, KPI cards, or analytics charts).
- Search by customer name, phone, email, or order number, plus status tabs and pagination.
- Order detail modal with line items, delivery fee, WhatsApp shortcut, and optimistic status updates.
- Verified Resend notifications saved privately in D1 with duplicate prevention.
- Manual historical import of order emails retained by Resend and CSV export of loaded orders.

## Deployment & Access

The repository's GitHub Actions workflow tests and publishes only the static allowlist in `dist/`. Run `npm ci`, `npm test`, and `npm run build` locally. `js/config.js` contains only the public API URL.

Sync the backend copy when changing `server/`:

    node tools/sync-backend.mjs PATH_TO_BACKEND_CHECKOUT

Required backend settings:

- `ADMIN_ORIGIN`: `https://nexweb-dot.github.io` (localhost origins are automatically permitted when running locally)
- `CF_ACCESS_TEAM_DOMAIN`: your Cloudflare Access team domain (e.g. `yourteam.cloudflareaccess.com`)
- `CF_ACCESS_AUD`: the Cloudflare Access Application Audience (AUD) tag protecting `/api/admin/*`
- `ADMIN_NOTIFY_EMAIL`: same order recipient as checkout
- `RESEND_ADMIN_API_KEY` (or `RESEND_API_KEY`): key for retrieving email history and configuring the order webhook
- `RESEND_WEBHOOK_SECRET`: optional env secret if not using `/api/admin/setup-resend`

On localhost (`127.0.0.1` / `localhost`), `/api/admin/*` allows passwordless local access. On non-local hosts, `/api/admin/*` requires valid `CF_ACCESS_TEAM_DOMAIN` and `CF_ACCESS_AUD` configuration and verifies `Cf-Access-Jwt-Assertion` / `CF_Authorization`.

## Verification

`npm test` checks email parsing, Cloudflare Access & localhost auth, CORS, database operations, status conflicts, webhook signatures, analytics, and Resend setup using test data. Browser checks in `tools/check-ui.mjs` use Playwright with mocked API responses.
