# RelayDesk

RelayDesk is a self-hosted customer-support workspace for small businesses and web agencies. Build a searchable help center, answer common questions through an embeddable website widget, and organize customer inquiries in one inbox.

## Release 0.2.0 — tested preview

**[Watch the 32-second product walkthrough](docs/relaydesk-demo.mp4)** — recorded from the running application with fictional customer data.

### Features

- Password-protected admin workspace with server-side sessions
- Dashboard showing articles, widget queries, match rate and new inquiries
- Create, edit, delete and search knowledge-base articles
- Keyword-based answers drawn from the published knowledge base, with source titles
- Embeddable support launcher and customer contact form
- Lead inbox, status tracking and CSV export
- Responsive layouts, local SQLite and Cloudflare Workers/D1 persistence
- Product landing page at `/landing`, search metadata, robots and sitemap

### Run locally

Requires Node.js 24 or later. No runtime npm dependencies.

```bash
export ADMIN_PASSWORD='replace-with-a-long-unique-password'
export SEED_DEMO=1  # optional example articles on an empty database
npm start
```

Open http://127.0.0.1:3000 for admin or http://127.0.0.1:3000/landing for the product page. Use a long, unique password. Do not use real customer data in public demonstrations.

| Environment variable | Description |
|---|---|
| ADMIN_PASSWORD | Required, unique; 12–512 characters in Node mode |
| PORT | HTTP port, default 3000 |
| HOST | Listening interface, default 127.0.0.1 |
| DB_PATH | SQLite file, default data/relaydesk.sqlite |
| SEED_DEMO | Set to 1 to seed an empty database with example articles |
| SECURE_COOKIE | Set to 1 behind HTTPS |
| PUBLIC_ORIGIN | Public HTTPS origin for origin validation and sitemap |

### Cloudflare Workers + D1 deployment

This edition uses a D1 database for persistent articles, inquiries, analytics, sessions and rate limits. It was tested with the local Wrangler runtime, not yet on a public URL. On the Workers Free plan, quotas apply. Check [Cloudflare pricing](https://www.cloudflare.com/plans/developer-platform-pricing/) and [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) before deployment; do not upgrade to a paid plan if a free-only deployment is required.

1. Create a free Cloudflare account and log in to Wrangler using the official browser flow.
2. Run `npx wrangler d1 create relaydesk`. Replace the placeholder database ID in `wrangler.toml` with the returned ID; use a new DB, not an existing production database.
3. Run `npx wrangler d1 migrations apply relaydesk --remote`.
4. Set a long randomly generated administrator password of at least 24 characters via `npx wrangler secret put ADMIN_PASSWORD`. Never commit the value or a .dev.vars file. The Worker assumes a high-entropy administrator secret.
5. Optional: on a new disposable demo database only, run `npx wrangler d1 execute relaydesk --remote --file docs/seed-demo.sql`.
6. Run `npx wrangler deploy`, open the reported HTTPS URL and verify `/api/health`, `/landing`, administrator sign-in and the widget. Keep administrator credentials private.

For the Node edition on traditional hosting, use a host with a persistent filesystem, HTTPS, a reverse proxy, a private database, secure cookies and backups. Ephemeral serverless filesystems cannot safely hold the SQLite file.

### Test suite

```bash
npm test
```

Browser testing requires a development-only Playwright installation:

```bash
npm install --no-save playwright
npx playwright install chromium
node test/browser.cjs
```

Set CHROMIUM_PATH only if a custom installed Chromium binary is needed. Screenshots and video are written under the ignored test-results directory. Set SHOWCASE=1 for a slower, recording-friendly walkthrough.

D1 local integration: install Wrangler, apply migrations with `--local`, set a unique test-only ADMIN_PASSWORD in an ignored .dev.vars file, and run `npx wrangler dev --local`. Then set WORKER_TEST_PASSWORD to the same test secret and run `node test/worker-smoke.mjs`. Use a disposable database.

### Validation

- 10 Node API and persistence tests passed, including article CRUD, answer matching, inquiry status, CSV formula protection, authentication, malformed and oversized requests, cross-origin protection, login throttling and restart persistence.
- Chromium automated end-to-end flow passed, including wrong-password rejection, login, article creation, widget answers, inquiry capture, status, export, reload, mobile viewport and logout.
- Local D1 integration smoke flow passed for assets, sitemap, auth, article CRUD, matching, contact, status, CSV, dashboard, cross-origin rejection and logout.
- Demo recording shows the real local interface, not a UI mockup. No real customer information was used.

### Limitations and operational considerations

This is a tested single-workspace preview, not a certified or bug-free product. Keyword matching can miss paraphrases and does not generate answers. Browser testing to date covers Chromium; Safari, Firefox and assistive-technology testing remain. No multi-tenant accounts or staff roles. Node sessions and rate limits are process-local; D1 mode persists them. Configure reliable backups, limits, a strong admin password, privacy disclosures, data retention and deletion procedures before handling real customer information. Review the security and provider quotas for your use case. The public widget is accessible without an account.

### Ownership and commercial inquiries

Jahanzaib Ali · jahanzaib8845@gmail.com

Contact for installation, customization and deployment services. The public repository does not by itself grant a commercial redistribution license. Marketplace licensing and support terms will be finalized before paid distribution.
