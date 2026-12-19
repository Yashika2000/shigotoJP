# ShigotoJP

An Express and Handlebars workplace Japanese translator with a personal learning report.

## Run

Use Node.js 24. Install packages with `npm install`, then add the following to `.env`:

```text
GEMINI_API_KEY=your_api_key
PORT=3000
# Required on Render; optional locally (development has an on-disk database):
# DATABASE_URL=postgresql://user:password@host:5432/shigotojp
```

Run `npm start` or `npm run dev` and open http://localhost:3000. Restart an already running server after updating the server code. In PowerShell environments that block npm.ps1, use `npm.cmd` instead of `npm`.

## Features

- `/tool`: one translator with EN → JP and JP → EN directions, separate input drafts and results, hiragana/romaji reading modes, kanji ruby annotations, vocabulary, grammar, and tone analysis.
- `/learning_report`: automatically saved translations, searchable vocabulary with kanji and hiragana, most encountered words, grammar patterns, and kanji recall practice. Katakana-only words are omitted from the word bank. Frequency counts the translations containing each word, once per translation. Mark words as remembered or learning.
- `/daily_report` and `/understand` redirect to the shared translator. Existing API endpoint aliases remain available.
- Theme starts from the system preference and remembers explicit changes across pages.

Guest learning history uses localStorage (`shigotojp.learning.v1`). Signed-in history uses PostgreSQL and a separate per-account browser cache. Account history syncs between devices after signing in with the same username. New offline work stays in the browser copy and syncs after reconnecting; wait for the account-saved status before relying on another device. Clearing site data removes unsynced browser-only changes, so export backups periodically.

`/account` provides registration, sign-in, sign-out, password recovery, explicit upload of existing guest history, and manual syncing. Passwords use salted scrypt hashes. Sessions use HTTP-only, same-site cookies and database-stored token hashes, with a 30-day expiry. Production cookies require HTTPS. A recovery code is shown once at signup; save it privately. Resetting a password requires that code, replaces it with a new code, and invalidates existing sessions. There is no email-based recovery. If both the password and recovery code are lost, the account cannot be recovered through this app.

Accounts are enabled when `DATABASE_URL` is configured. In local development, if it is absent, the app uses an embedded PostgreSQL database saved in `.data/shigotojp`. Install development dependencies with `npm install` to use it. Local accounts and progress survive server restarts; `.data/` is ignored by Git. `LOCAL_DATABASE_PATH` can change that directory. Keep the database directory when moving your local app, or export a learning backup.

The local database fallback is disabled in production and on Render because the service filesystem is temporary. Render requires `DATABASE_URL` for sign-in, registration, and durable account history. Without it, the account page explains that account storage is not enabled; browser saving and export/import remain available. After configuring the database and restarting/redeploying, use **Check connection again** to enable the form without clearing browser data. Tables are created idempotently during server startup. Database startup failure stops the app rather than claiming account storage is available.

Learning Report includes **Export backup** and **Import backup**. Backups include full translations, vocabulary, grammar, and timestamped recall states. Imports merge with existing history and skip duplicate translations. Recall changes use their latest timestamp; on an exact timestamp tie, “Learning” wins. Guest and signed-in account histories remain separate until explicitly merged. A backup contains the workplace text you translated, so store it where you normally keep those documents.

## Deploy on Render

The repository includes `render.yaml`, a Blueprint defining a Node web service and PostgreSQL database in the same region. The plans in that file are paid resources; review Render's resource summary and billing before creating them. Nothing is deployed automatically by this code change.

1. Push the project to your Git repository and create a **Blueprint** in Render using that repository.
2. Supply `GEMINI_API_KEY` when Render requests it. The Blueprint connects `DATABASE_URL` to the database's internal connection string, sets `NODE_ENV=production`, and configures `/health` as the health check. Review the proposed paid resources before creating them.
3. After deployment, open `/account`, create your account, and download the recovery code.
4. If using a custom domain, set `APP_ORIGIN` to its exact HTTPS origin, such as `https://japanese.example.com`, without a path. Otherwise the built-in `RENDER_EXTERNAL_URL` is used for same-origin request validation.

For an existing Render web service, create a Postgres database in the same region and set its **internal** connection URL as `DATABASE_URL` in the service's environment. Set `NODE_ENV=production`, keep `GEMINI_API_KEY`, and redeploy. If an external PostgreSQL provider requires TLS, set `DATABASE_SSL=true`; certificates are verified. Database URLs and API keys belong in environment settings, never in committed files.

Use a paid PostgreSQL plan for ongoing storage. Render's free databases expire after 30 days, and free web-service filesystem changes do not survive restarts/redeployments. See [Render storage limits](https://render.com/docs/free#free-postgres), [database connections](https://render.com/docs/postgresql-creating-connecting#connect-to-your-database), and [Blueprint configuration](https://render.com/docs/blueprint-spec).

### Transfer your existing localhost progress

1. Restart your local app with the updated code, using the same browser profile and original port where your progress was saved.
2. Open **Learning Report → Export backup** on localhost.
3. On the Render site, sign in, then open **Learning Report → Import backup** and select the exported JSON file.
4. Wait for “Saved to your account” in the sync status. The original localhost history and backup file remain intact.

If you sign in on the same origin where guest history already exists, `/account` also offers **Upload this browser's guest history**. That operation keeps the guest copy and merges it into the account; repeating it does not duplicate translations.

Translations use Gemini 2.5 Flash with a required JSON schema. The server validates the response, aligns kanji readings against the Japanese source, preserves source whitespace and unannotated kana, and rejects changed or unread kanji. Provider failures, malformed results, invalid input, network errors, timeouts, clipboard failures, and browser storage failures have explicit messages. Workplace input and AI output are not logged by the server.

## Verify

```text
npm test
```

The automated suite tests HTTP routes, input validation, provider error handling, reading alignment, client direction switching, persistence, quota failures, escaped rendering, and theme changes without a paid API call. Account tests run the actual PostgreSQL queries in an embedded PostgreSQL engine (PGlite), including account isolation, cookie/session handling, recovery, rate limits, duplicate imports, stale-device merges, and database/app reloads. Sync tests cover reconnects, account switching, cookie races, and corrupt caches. The small DOM harness checks behavior; it does not replace a visual browser review or a live Render deployment check.

To run an optional live Gemini check using two generic workplace sentences:

```text
node test/live-smoke.cjs
```
