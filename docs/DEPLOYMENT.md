# Cloud deployment (Workers + D1)

This is the standalone Cloudflare deployment path. It does not require the original `.openai` hosting configuration. The existing local SQLite workflow is unchanged.

## Deploy

1. Use an actively supported Node.js LTS version, sign in to Cloudflare and run `npx wrangler@4 login`.
2. For a new installation, run `npx wrangler@4 d1 create spool-studio-db`. If a database already exists, use `npx wrangler@4 d1 list` instead.
3. Replace the placeholder `database_id` in root `wrangler.jsonc` with the actual D1 database ID. The binding must remain `DB`.
4. Run `npm run build`, then `npx wrangler@4 d1 migrations apply DB --remote` to initialize the cloud schema. Use a new database for this initial migration, not the existing local SQLite file.
5. Run `npx wrangler@4 deploy`. If prompted, configure the workers.dev subdomain in your account.
6. Run `npx wrangler@4 secret put GEMINI_API_KEY` and paste the private API key at its prompt. Never commit the key or put it in `public` or the Wrangler configuration.
7. Open the resulting HTTPS URL in a separate browser or on another device. Test microphone permissions, auto-detect, mixed speech, saving, editing, deleting, and exports. Test archive isolation in a second browser session.

The `ASSETS` binding serves the built frontend, including original artwork, font assets and optional Whisper files. The Worker handles the API routes; D1 persists transcript records and speech quota counters. The public demo defaults to 12 token requests per browser and 40 globally per UTC day (with separate refinement counters). Provider quotas and Cloudflare limits also apply. Use further abuse protections before broader production use. Recognition and native-script refinement send audio to Google; the optional offline engine runs locally in the visitor's browser. Never publish local database files or credentials.

The placeholder D1 ID is not a working database. Cloud account provisioning and a live deployment must be completed before sharing a public link.
