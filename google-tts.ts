import { GoogleAuth } from 'google-auth-library';

export type VoiceInfo = {
  name: string;
  languageCodes: string[];
  ssmlGender: string;
  naturalSampleRateHertz: number;
};

const auth = new GoogleAuth({
  credentials: process.env.GOOGLE_SERVICE_ACCOUNT_JSON
    ? JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON)
    : undefined,
  scopes: ['https://www.googleapis.com/auth/cloud-platform'],
});

const voiceCache = new Map<string, { expiresAt: number; voices: VoiceInfo[] }>();

async function googleAccessToken(): Promise<string> {
  const token = await auth.getAccessToken();
  if (!token) throw new Error('Google Cloud credentials did not return an access token.');
  return token;
}

export async function listGoogleVoices(languageCode: string): Promise<VoiceInfo[]> {
  const cached = voiceCache.get(languageCode);
  if (cached && cached.expiresAt > Date.now()) return cached.voices;

  const token = await googleAccessToken();
  const url = new URL('https://texttospeech.googleapis.com/v1/voices');
  url.searchParams.set('languageCode', languageCode);
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Google voice list failed (${response.status}): ${detail.slice(0, 500)}`);
  }
  const body = (await response.json()) as { voices?: VoiceInfo[] };
  const voices = (body.voices ?? []).filter((voice) => !voice.name.includes('Studio'));
  voiceCache.set(languageCode, { voices, expiresAt: Date.now() + 60 * 60 * 1000 });
  return voices;
}

export async function synthesizeGoogleSpeech(input: {
  text: string;
  languageCode: string;
  voiceName: string;
  speakingRate: number;
}): Promise<Buffer> {
  const token = await googleAccessToken();
  const response = await fetch('https://texttospeech.googleapis.com/v1/text:synthesize', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      input: { text: input.text },
      voice: { languageCode: input.languageCode, name: input.voiceName },
      audioConfig: { audioEncoding: 'MP3', speakingRate: input.speakingRate },
    }),
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Google speech generation failed (${response.status}): ${detail.slice(0, 500)}`);
  }

  const body = (await response.json()) as { audioContent?: string };
  if (!body.audioContent) throw new Error('Google returned no audio content.');
  return Buffer.from(body.audioContent, 'base64');
}
