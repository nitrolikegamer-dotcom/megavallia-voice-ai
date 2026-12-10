# Megavallia Voice AI

Standalone script-to-speech product for `voice.megavallia.com`. The first release uses Google Cloud Text-to-Speech through a server-only adapter. It shares the existing Megavallia Supabase user database, but the browser sign-in on this subdomain is initially separate from the www site session.

## Project layout

- `web/` — React + Vite frontend.
- `server/src/voice-ai/` — Express router and Google TTS adapter to copy into the existing Megavallia API.
- `server/supabase/migrations/` — additive tables and safe credit reserve/refund functions.
- Root files — original starter files already present in the repository.

## Backend integration

Copy `server/src/voice-ai/` into the existing Express server's `src/` directory. Install:

```bash
npm install @supabase/supabase-js google-auth-library express-rate-limit
```

Reuse the existing service-role Supabase client export. In the existing Express app, after JSON middleware, mount:

```ts
import { createVoiceAiRouter } from './voice-ai/routes.js';
import { supabaseAdmin } from './services/supabase.js'; // adjust to the actual existing export path/name
app.use('/api/voice-ai', createVoiceAiRouter({ supabaseAdmin }));
```

Do not replace the existing server or its routes. Adjust only the Supabase client import to match the existing project.

Apply `server/supabase/migrations/202612100001_voice_ai.sql` to the same Supabase project. It creates only `voice_ai_*` tables/functions and does not alter existing tables.

Set these server-side environment variables:

```env
SUPABASE_URL=https://YOUR_PROJECT.supabase.co
SUPABASE_ANON_KEY=YOUR_EXISTING_SUPABASE_ANON_OR_PUBLISHABLE_KEY
GOOGLE_SERVICE_ACCOUNT_JSON={"type":"service_account",...}
VOICE_AI_STARTER_CREDITS=10000
VOICE_AI_MAX_INPUT_BYTES=4500
```

`GOOGLE_SERVICE_ACCOUNT_JSON` is a secret. Never commit it or expose it through `VITE_` variables. Enable the Cloud Text-to-Speech API, restrict the service account, and configure billing budget alerts and API quotas before launch.

## Frontend deployment

From `web/`:

```bash
npm install
npm run build
```

Set the static host's build environment:

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_EXISTING_SUPABASE_ANON_OR_PUBLISHABLE_KEY
VITE_API_BASE_URL=https://megavallia.onrender.com
```

Deploy `web/dist` as a separate static site. Connect `voice.megavallia.com` using the DNS instructions from the static host. Do not alter `www.megavallia.com` or the existing API DNS records.

## MVP scope and limitations

- Paste or upload a `.txt` script, choose language/voice/speed, generate MP3, preview and download.
- Languages exposed initially: US English, UK English, Swahili (Kenya), Afrikaans, French, Arabic and Portuguese. The backend returns voices actually available from Google for each selected language; quality and accent suitability should be tested with native speakers.
- The browser receives the MP3 directly. The audio is not permanently stored yet. Generation history stores metadata only, not scripts or audio. Add a Megavallia Cloud storage adapter after verifying its upload contract.
- Each account receives a one-time starter balance (default 10,000 character credits). This is not a daily reset. Credit multipliers are internal weights, not provider prices or a customer selling price.
- Voice cloning and public paid plans are not included.
- The Express rate limiter is process-local. Use a shared store such as Redis before running multiple API instances.
