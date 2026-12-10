# Megavallia Voice AI — upload package

This package completes the standalone Voice AI project. It does not replace the Megavallia social app or the existing API.

## Files to add to GitHub

Extract this ZIP on your Android phone. In the `megavallia-voice-ai` repository, choose **Add file → Upload files**, then upload the extracted files/folders while preserving their folder paths. If GitHub mobile does not preserve folders, create the folders first and upload each file into its matching folder.

The package includes:
- `web/` — complete React/Vite frontend.
- `server/src/voice-ai/` — backend router and Google TTS adapter.
- `server/supabase/migrations/` — isolated database migration.
- Existing root starter files are included for reference and compatibility.

Do not upload `.env` files or service-account JSON. There are no real secrets in this ZIP.

## Important deployment notes

This is source code, not a one-click live deployment. Before public launch:
1. Add the backend router to the existing Express API as shown in README.md.
2. Install backend dependencies in the existing server.
3. Apply the SQL migration to the existing Megavallia Supabase project.
4. Add server secrets in the API host's environment settings.
5. Deploy `web/` as a separate static site and connect `voice.megavallia.com`.

The starter intentionally returns generated MP3 audio to the browser and does not permanently store audio yet. This avoids silently sending files to another storage provider. Megavallia Cloud storage can be connected after its upload endpoint is confirmed.

Google Cloud Text-to-Speech requires an enabled billing account and API credentials. Set a strict budget alert/quota before enabling public generation. Never place the Google service account key in GitHub or frontend variables.
