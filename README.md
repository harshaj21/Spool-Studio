# Spool Studio

A multilingual speech-to-text workspace with an original vintage reel-to-reel recording interface, editable transcripts, searchable relational archive, and TXT/PDF export.

## Run locally

Use Node.js 22.13+ (an active LTS release is recommended). Create `.env` in the project root, never under `public`:

```dotenv
GEMINI_API_KEY=your_private_key
GEMINI_MODEL=gemini-3.5-transcribe-live
```

Run `node --env-file=.env --experimental-sqlite local-server.mjs` and open http://127.0.0.1:4173. The app uses the fixed Gemini 3.5 Transcribe Live model. Never commit `.env`; `.gitignore` excludes it. Without the secret, the cloud engine reports an error; use Studio guide > Use offline Whisper instead.

## Features

- Live microphone and uploaded audio recognition via Gemini Live, with automatic language detection and language hints for supported languages.
- Web Audio worklet, PCM streaming and interim/final transcript rendering. The cloud demo limits a take to two minutes and uses single-use short-lived credentials. Audio uploads stream at approximately real-time speed.
- Optional bundled open-source Whisper Tiny engine for offline recognition after assets load. Accuracy is not guaranteed; review the output. Play sample demonstrates prepared captions; Run model test invokes the selected recognition engine.
- SQLite locally, Cloudflare D1 in production. Browser-session isolation, create/read/update/delete, draft recovery, search, text export and browser print-to-PDF.
- Original Blender-rendered tape animation, responsive vintage layout, sidebar and theme switching.

## Public hosting (Cloudflare Workers + D1)

Run `npm run build` to create `dist/client` and `dist/server`. The generated `dist/server/wrangler.json` has a placeholder D1 database ID. Replace it with the real D1 ID from your Cloudflare account and apply `drizzle/0001_create_transcripts.sql` to a new database (do not reapply to an existing archive). Set `GEMINI_API_KEY` as a Worker secret via the dashboard or `wrangler secret put GEMINI_API_KEY` from `dist/server`; then deploy the worker with Wrangler. The token route initializes its quota table on first use. The original ChatGPT-hosted site is not updated by this local build. GitHub Pages alone cannot run the backend.

Never publish the local database or key. The repository includes the original model/assets; do not place secrets under the public directory. Public reviewers need only the deployed HTTPS link. Verify recording, mixed speech, upload, CRUD and exports from a separate browser before sharing. The optional `GEMINI_DAILY_SESSIONS` environment variable defaults to 40 token requests per UTC day globally; each browser session is limited to 12 requests per day. Failed token requests count toward these limits. These are demo protections, not a full authentication or abuse-prevention system; use hosting rate limits and provider quotas before broader release.

## Privacy

The default cloud engine sends audio directly from the browser to Google using short-lived scoped credentials created by the backend. Google may use free-tier API data to improve products. Use offline Whisper for sensitive audio if appropriate. The archive stores transcript text, title, duration and language selection, not raw audio. Browser sessions are not authenticated accounts. Clearing cookies disconnects the browser from its archive.

## Validation

`npm test` checks existing archive integration. `node --test scripts/gemini.test.mjs` tests token provisioning with a mock upstream, limits, credential isolation and PCM conversion. `npm run build` packages the Worker. Real Gemini token creation, microphone recognition and actual cloud deployment must be tested using the owner's private key. No measured accuracy claim is made.

## Code map

- `public/studio/audio.js`: cloud capture, streaming, interim and final transcript lifecycle.
- `public/studio/whisper-audio.js`, `speech-worker.js`: optional self-hosted engine.
- `src/gemini-token.js`: server-side token issuance and quotas.
- `public/studio/studio.js`: UI state, archive controls and exports.
- `src/archive.js`: shared relational CRUD API.
- `local-server.mjs`, `src/worker.js`: local and cloud entry points.
- `design/`: original 3D artwork generation source. Third-party licenses are in the original asset folders.
