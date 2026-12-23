# RelayDesk

RelayDesk is a self-hosted customer-support workspace for small businesses and web agencies. Create a searchable help center, answer common questions through an embeddable website widget, and keep customer inquiries in one inbox.

## Current release: 0.1.0 development preview

This checkpoint includes a working local Node.js application and a SQLite database. It is not a production-certified commercial release yet.

### Features
- Password-protected admin workspace with server-side sessions
- Dashboard showing articles, widget queries, match rate and new inquiries
- Create, edit, delete and search knowledge-base articles
- Keyword-based answers drawn from the published knowledge base, with source titles
- Customer contact form and searchable help via the website widget
- Lead inbox, status tracking, and CSV export
- Embeddable support launcher with iframe isolation
- Responsive interface and locally persistent SQLite storage

### Run locally

Requirements: Node.js 24 or later. No runtime npm dependencies are required.

```bash
export ADMIN_PASSWORD='replace-with-a-long-unique-password'
export SEED_DEMO=1  # optional: sample help center articles
npm start
```

Open http://127.0.0.1:3000 and use the password you set. Set SEED_DEMO only when starting with an empty example database. Never publish a demo password or real customer information.

### Configuration

| Environment variable | Description |
|---|---|
| ADMIN_PASSWORD | Required unique password, at least 12 characters |
| PORT | HTTP port; default 3000 |
| HOST | Listening interface; default 127.0.0.1 |
| DB_PATH | SQLite database path; default data/relaydesk.sqlite |
| SEED_DEMO | Set to 1 to add example knowledge articles on an empty database |
| SECURE_COOKIE | Set to 1 under HTTPS |
| PUBLIC_ORIGIN | Public HTTPS origin for origin validation behind a reverse proxy |

### Test

```bash
npm test
```

For browser testing install Playwright and Chromium into your development environment, then run:

```bash
npm install --no-save playwright
npx playwright install chromium
CHROMIUM_PATH=/path/to/chromium node test/browser.cjs
```

The browser script covers login, failed login, article creation, customer answers, inquiry submission, inbox status changes, CSV download, session refresh, mobile overflow and logout. It also records a video and screenshots under test-results when the browser runtime is functional.

### Deploying

The source currently requires a persistent filesystem and a Node.js 24 runtime. Use HTTPS, a strong password, backups, an appropriate reverse proxy, and secret environment variables. Keep the database private. Ephemeral serverless filesystems are not suitable for storing the SQLite database; use a persistent database adapter before deploying this application to a serverless hosting provider.

### Current validation and limitations

Seven API tests passed. JavaScript syntax checks passed. Browser execution could not start in the initial development environment because the Chromium binary was missing. The E2E script, cross-browser validation, video recording, production deployment and broader security review remain outstanding. The retrieval engine is keyword-based, not a generative model; it can miss paraphrased questions. The application has one admin workspace; multi-tenant and staff-role features are not yet implemented. Session and rate limits are process-local and need a shared store before scaling. Make sure your site displays an appropriate privacy notice and follows your applicable obligations when collecting customer information.

### Live demo and walkthrough

Pending verified deployment and browser recording. Links will be added only once they work.

### Ownership

Jahanzaib Ali
Contact: jahanzaib8845@gmail.com

Development checkpoint. Commercial license terms and marketplace-specific distribution requirements must be finalized before public distribution.
