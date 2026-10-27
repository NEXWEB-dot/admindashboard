# ANRAF admin dashboard

Dashboard: https://nexweb-dot.github.io/admindashboard/
Private API: https://anrafstudiobackend.pages.dev/api/admin/

The existing Cloudflare Pages backend hosts the protected admin API alongside its
unchanged checkout implementation. The dashboard screens stay on GitHub Pages.
The storefront repository is not part of this change.

## Features

- Password sign-in with one-hour sessions and server-side login rate limiting.
- Order list, customer details, sizes, totals, search, pagination and status updates.
- Customer counts by distinct phone number and order values excluding cancellations.
- Verified Resend notifications saved privately in D1 with duplicate prevention.
- Historical import of order emails still retained by Resend; no email is sent.
- Daily Cloudflare unique-IP traffic estimates and page views for the storefront zone.
- Read-only Sanity catalog. Product editing remains in Sanity Studio.

## Deployment

The repository's GitHub Actions workflow tests and publishes only the static
allowlist in dist. In Settings → Pages, select GitHub Actions. Run npm ci,
npm test and npm run build locally. js/config.js contains only the public API URL.

The backend repository is NEXWEB-dot/anrafstudiobackend. Its admin/ source is copied
from this repository's server/ using:

    node tools/sync-backend.mjs PATH_TO_BACKEND_CHECKOUT

The backend includes two Pages handlers, an admin-only middleware delegation,
the jose/linkedom/svix dependencies, nodejs_compat, and a DB binding to anraf-admin.
Checkout, catalog and config implementations are unchanged. Keep the server source
and its backend copy synchronized when changing the API.

Required backend settings:

- ADMIN_ORIGIN: https://nexweb-dot.github.io
- ADMIN_PASSWORD: independent random password, at least 20 characters.
- ADMIN_SESSION_SECRET: independent random secret, at least 32 characters.
- ADMIN_NOTIFY_EMAIL: same order recipient as checkout.
- RESEND_ADMIN_API_KEY: dedicated Full access key for retrieving email history and
  configuring the order webhook. The existing RESEND_API_KEY is a fallback; the
  checkout key is never overwritten by admin setup.
- CLOUDFLARE_ZONE_ID: the storefront zone ID.
- CLOUDFLARE_ANALYTICS_TOKEN: restricted Zone → Analytics → Read token for that zone.

Store keys as encrypted Cloudflare Pages secrets. After setting secrets, redeploy
that backend. Apply admin-migrations/ with Wrangler D1 migrations. The authenticated
POST /api/admin/setup-resend endpoint creates or adopts the email.sent webhook;
its signing secret is stored only in the private database. It can alternatively
use an encrypted RESEND_WEBHOOK_SECRET environment secret. Webhook URL:
https://anrafstudiobackend.pages.dev/api/webhooks/resend.

Local secret entry can be opened with node tools/connect-local.mjs PATH_TO_BACKEND.
It listens only on 127.0.0.1, validates origin, and saves credentials in the backend's
ignored .wrangler/provider-secrets.json. Stop the server after setup. Never commit
.wrangler, .dev.vars, credentials or customer data. Rotate the session secret to
revoke all dashboard sessions. A separate admin hostname offers stronger browser
isolation than the shared nexweb-dot.github.io origin.

## Meaning and limits

The existing checkout saves no order database records. This dashboard captures
successful admin order emails; failed or expired emails cannot be recovered.
The parser targets the existing notification format and rejects incomplete data.
Import preserves existing order statuses. Failed webhook requests return an error
so Resend can retry. Configure the webhook before relying on ongoing capture.

Customer counts are buyers, not visitors. Visitors are daily Cloudflare unique-IP
estimates across the zone (including bots/subdomains); they are not registered users
or weekly unique people. Traffic must pass through the Cloudflare zone. Analytics
shows the last seven complete UTC days; order dates display in Asia/Karachi.
Order values do not prove payment. Status changes do not send messages, restore
inventory, refund payments or change checkout.

## Verification

npm test checks parsing, authentication, database operations, status conflicts,
webhook signatures and analytics using test data. Browser checks in tools/check-ui.mjs
use Playwright with mocked providers; set PLAYWRIGHT_MODULE to an existing install
and optionally PLAYWRIGHT_CHANNEL=msedge. Screenshots stay in ignored test-results/.

The backend's original checkout suite has three pre-existing failures confirmed
against its untouched Git baseline. The admin authorization integration check passes.
Those checkout failures were not fixed as part of the dashboard request.

References: https://resend.com/docs/api-reference/emails/retrieve-email,
https://resend.com/docs/webhooks/verify-webhooks-requests,
https://developers.cloudflare.com/analytics/graphql-api/migration-guides/zone-analytics/.
