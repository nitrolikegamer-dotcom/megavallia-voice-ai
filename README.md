# Megavallia Voice AI — additive starter kit

This is an additive first-release starter for `voice.megavallia.com`. It does not replace the existing Megavallia app, website, API, authentication project, or storage service.

## Architecture

- `web/`: standalone Vite + React website.
- `server/src/voice-ai/`: an Express router mounted into the existing TypeScript API.
- `server/supabase/migrations/`: isolated tables and server-only credit RPC functions.
- Authentication: the same Supabase project and user accounts as Megavallia. The first release signs in again on the subdomain; it does not yet share the browser session with `www.megavallia.com`.
- Audio: returned directly to the browser for preview/download. Audio files are not yet persisted, so no third-party or ephemeral hosting is silently introduced. A later storage adapter can write to Megavallia Cloud.
- TTS: Google Cloud Text-to-Speech behind an adapter boundary. Voice choices are fetched dynamically from Google's API; the UI only offers voices actually returned for the selected language.

## 1. Add the backend files

Copy `server/src/voice-ai/` into the existing Express TypeScript server. Do not replace the existing `server/src` tree.

Install the dependencies from the existing `server` directory:

```bash
npm install @supabase/supabase-js google-auth-library express-rate-limit
```

Apply `server/supabase/migrations/202612100001_voice_ai.sql` to the same Supabase project used by Megavallia. Review the SQL before applying it. The new tables are isolated and do not modify existing tables.

Mount the router in the existing Express app (after your normal JSON middleware):

```ts
import { createVoiceAiRouter } from './voice-ai/routes.js';
import { supabaseAdmin } from './services/supabase.js'; // CHANGE THIS IMPORT to your existing service-role client export

app.use('/api/voice-ai', createVoiceAiRouter({ supabaseAdmin }));
```

If your project uses CommonJS/extensionless imports, adjust only the import suffix. Reuse the existing service-role Supabase client; do not create or expose a service-role client in the browser. If your service-role client export has another name/path, use that existing export.

Add these secrets to the existing API host's environment (Render, if that is still where the API runs):

```env
SUPABASE_URL=https://YOUR_PROJECT.supabase.co
SUPABASE_ANON_KEY=YOUR_EXISTING_SUPABASE_ANON_OR_PUBLISHABLE_KEY
GOOGLE_SERVICE_ACCOUNT_JSON={"type":"service_account",...}
VOICE_AI_STARTER_CREDITS=10000
VOICE_AI_MAX_INPUT_BYTES=4500
```

`GOOGLE_SERVICE_ACCOUNT_JSON` must be the complete service-account JSON stored as a secret. Never put it in the frontend, Git, or a public environment variable. In Google Cloud, enable the Cloud Text-to-Speech API and give the service account only the permissions it needs. Set a Google Cloud budget alert and API quota limits before public launch.

## 2. Deploy the standalone website

In `web/`:

```bash
npm install
npm run build
```

Set these build environment variables in the static host:

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_EXISTING_SUPABASE_ANON_OR_PUBLISHABLE_KEY
VITE_API_BASE_URL=https://megavallia.onrender.com
```

Deploy the `web/dist` output as a separate static site. Add `voice.megavallia.com` as its custom domain and configure the DNS record at your DNS provider to the static host's instructions. Do not change the existing `www.megavallia.com` or API records.

## 3. Google voice availability

The language picker includes English, Swahili (Kenya), Afrikaans, French, Arabic, and Portuguese as discovery choices. The backend fetches the actual available voices from Google for each language. Some language/model combinations may have no voice on the chosen endpoint or may be preview/premium-priced; the app reports the voices the API actually returns. Do not advertise a particular African accent until you have listened to and quality-tested it with native speakers.

Google's current pricing is character-based. Standard/WaveNet voices have a published monthly free allowance; premium tiers cost more. The code does not hard-code a selling price. Confirm the exact selected voice's current SKU and cost before setting customer plans.

## 4. First test

1. Start the existing API with the new router mounted and the environment variables set.
2. Start the web app locally using `npm run dev`.
3. Sign in with an existing Megavallia account (same account database; first login on this subdomain is separate from the www site's browser session).
4. Select a language, load voices, paste a short script, and generate.
5. Confirm the balance decreases by the script's character count and that the MP3 previews/downloads.
6. Test a provider failure and confirm credits are refunded.

## Important MVP limits

- The first release stores generation metadata only, not the generated MP3 or full script. The browser receives the audio for that session. Persistent downloads/history require a storage adapter; add one against Megavallia Cloud after confirming its upload contract.
- The first release gives each user a one-time starter balance (default 10,000 credits). This is not a daily reset and not an unlimited plan.
- Voice cloning is intentionally excluded. Add it only with documented consent and a provider that supports consent enforcement.
- The included in-memory rate limiter is per server process. For multiple API instances, move rate limiting to Redis or another shared store.
