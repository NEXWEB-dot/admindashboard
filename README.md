# ANRAF Orders History Dashboard (Standalone)

Self-contained Cloudflare Pages project combining the passwordless **Orders History** UI (`dist/`) and its private API (`functions/` → `server/`), completely isolated from the storefront backend (`anrafstudiobackend`).

## Architecture & Safety

- **Zero risk to `anraaf.com`:** `anrafstudiobackend` is untouched and stays dedicated to storefront `/api/config`, `/api/catalog`, and `/api/checkout`.
- **Same-origin UI + API:** `js/config.js` defaults `API_ORIGIN` to `''` (same origin), so `dist/` and `/api/admin/*` run on the same Cloudflare Pages domain.
- **Passwordless auth:**
  - On `localhost` / `127.0.0.1` (`npm run dev`), `/api/admin/*` allows passwordless local access.
  - On remote Cloudflare Pages deployments, protect the dashboard with **Cloudflare Zero Trust Access** (excluding `/api/webhooks/resend` if using Resend webhooks) and set `CF_ACCESS_TEAM_DOMAIN` + `CF_ACCESS_AUD` in Cloudflare Pages settings.

## Local Development

```bash
npm ci
npm test
npm run dev
```

Copy `.dev.vars.example` to `.dev.vars` to configure `RESEND_API_KEY` and `ADMIN_NOTIFY_EMAIL` locally.

## Standalone Live Deployment (Cloudflare Pages)

1. Deploy this repository as its own Cloudflare Pages project (`anraf-orders-dashboard` in `wrangler.toml`), with build command `npm run build` and output directory `dist` (or run `npm run deploy`).
2. Bind the `DB` D1 database to `anraf-admin` (`af6d52ff-0b99-4034-8a4f-8486d3f90581`) and apply migrations (`npm run db:migrate`).
3. Set environment variables / secrets in Cloudflare Pages:
   - `CF_ACCESS_TEAM_DOMAIN` (e.g. `yourteam.cloudflareaccess.com`)
   - `CF_ACCESS_AUD` (Application Audience tag from Cloudflare Access)
   - `ADMIN_NOTIFY_EMAIL` (same recipient as checkout, e.g. `Anrafstudio@gmail.com`)
   - `RESEND_ADMIN_API_KEY` or `RESEND_API_KEY` (to sync order emails from Resend)
   - `RESEND_WEBHOOK_SECRET` (optional, if using `/api/webhooks/resend`)
4. In Cloudflare Zero Trust Access, protect the entire `anraf-orders-dashboard` Pages domain (`/*`), leaving `/api/webhooks/resend` bypassed if you enable webhooks.

## Verification

`npm test` checks email parsing, Cloudflare Access & localhost auth, Pages Functions routing, CORS, database operations, status conflicts, webhook signatures, analytics, and Resend setup using test data.
