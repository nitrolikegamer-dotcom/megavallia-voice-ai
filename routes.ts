import { Router, type Request, type Response, type NextFunction } from 'express';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import rateLimit from 'express-rate-limit';
import { listGoogleVoices, synthesizeGoogleSpeech } from './google-tts.js';

type RouterOptions = { supabaseAdmin: SupabaseClient };
type AuthedRequest = Request & { voiceUserId?: string };

const ALLOWED_LANGUAGES = new Set(['en-US', 'en-GB', 'sw-KE', 'af-ZA', 'fr-FR', 'ar-XA', 'pt-PT']);
const MAX_BYTES = Number(process.env.VOICE_AI_MAX_INPUT_BYTES ?? 4500);
const STARTER_CREDITS = Number(process.env.VOICE_AI_STARTER_CREDITS ?? 10000);

function creditMultiplier(voiceName: string): number {
  if (voiceName.includes('Chirp3-HD')) return 8;
  if (voiceName.includes('Neural2')) return 4;
  return 1;
}

export function createVoiceAiRouter({ supabaseAdmin }: RouterOptions): Router {
  const router = Router();
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_ANON_KEY) {
    throw new Error('Voice AI requires SUPABASE_URL and SUPABASE_ANON_KEY on the server.');
  }
  const authClient = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  router.use(rateLimit({ windowMs: 60_000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false }));
  router.use(async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const header = req.header('authorization') ?? '';
      const token = header.startsWith('Bearer ') ? header.slice(7) : '';
      if (!token) return res.status(401).json({ error: 'Please sign in to Megavallia Voice AI.' });
      const { data, error } = await authClient.auth.getUser(token);
      if (error || !data.user) return res.status(401).json({ error: 'Your session is invalid or expired. Please sign in again.' });
      req.voiceUserId = data.user.id;
      next();
    } catch (error) { next(error); }
  });

  router.get('/voices', async (req, res) => {
    try {
      const languageCode = String(req.query.languageCode ?? 'en-US');
      if (!ALLOWED_LANGUAGES.has(languageCode)) return res.status(400).json({ error: 'Unsupported language.' });
      res.json({ voices: await listGoogleVoices(languageCode) });
    } catch (error) {
      console.error('[voice-ai] voices:', error);
      res.status(502).json({ error: 'Could not load voices from the speech provider.' });
    }
  });

  router.get('/balance', async (req: AuthedRequest, res) => {
    const userId = req.voiceUserId!;
    const { error: initError } = await supabaseAdmin.rpc('ensure_voice_ai_wallet', {
      p_user_id: userId, p_starter_credits: STARTER_CREDITS,
    });
    if (initError) return res.status(500).json({ error: 'Could not initialize your character balance.' });
    const { data, error } = await supabaseAdmin.from('voice_ai_wallets')
      .select('balance_credits').eq('user_id', userId).single();
    if (error) return res.status(500).json({ error: 'Could not load your character balance.' });
    res.json({ balance: Number(data.balance_credits) });
  });

  router.get('/history', async (req: AuthedRequest, res) => {
    const { data, error } = await supabaseAdmin.from('voice_ai_generations')
      .select('id, character_count, credits_charged, language_code, voice_name, created_at')
      .eq('user_id', req.voiceUserId!).order('created_at', { ascending: false }).limit(20);
    if (error) return res.status(500).json({ error: 'Could not load generation history.' });
    res.json({ generations: data ?? [] });
  });

  router.post('/generate', async (req: AuthedRequest, res) => {
    const userId = req.voiceUserId!;
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    const languageCode = typeof req.body?.languageCode === 'string' ? req.body.languageCode : '';
    const voiceName = typeof req.body?.voiceName === 'string' ? req.body.voiceName : '';
    const speakingRate = Number(req.body?.speakingRate ?? 1);
    if (!text) return res.status(400).json({ error: 'Enter a script first.' });
    if (Buffer.byteLength(text, 'utf8') > MAX_BYTES) return res.status(413).json({ error: `Maximum script size is ${MAX_BYTES} UTF-8 bytes per request.` });
    if (!ALLOWED_LANGUAGES.has(languageCode)) return res.status(400).json({ error: 'Unsupported language.' });
    if (!Number.isFinite(speakingRate) || speakingRate < 0.75 || speakingRate > 1.25) return res.status(400).json({ error: 'Speaking speed must be between 0.75x and 1.25x.' });

    let reservedCredits = 0;
    try {
      const voices = await listGoogleVoices(languageCode);
      if (!voices.some(v => v.name === voiceName && v.languageCodes.includes(languageCode))) {
        return res.status(400).json({ error: 'Select a voice from the available voice list.' });
      }
      const characterCount = Array.from(text).length;
      reservedCredits = characterCount * creditMultiplier(voiceName);
      const { data: reserved, error: reserveError } = await supabaseAdmin.rpc('reserve_voice_ai_credits', {
        p_user_id: userId, p_credits: reservedCredits, p_starter_credits: STARTER_CREDITS,
      });
      if (reserveError) throw reserveError;
      if (reserved !== true) return res.status(402).json({ error: 'Not enough Voice AI credits.' });

      const audio = await synthesizeGoogleSpeech({ text, languageCode, voiceName, speakingRate });
      const { error: historyError } = await supabaseAdmin.from('voice_ai_generations').insert({
        user_id: userId, character_count: characterCount, credits_charged: reservedCredits,
        language_code: languageCode, voice_name: voiceName,
      });
      if (historyError) console.error('[voice-ai] history insert failed:', historyError.message);
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Content-Length', String(audio.length));
      res.setHeader('Content-Disposition', `attachment; filename="megavallia-voice-${Date.now()}.mp3"`);
      return res.send(audio);
    } catch (error) {
      console.error('[voice-ai] generation failed:', error);
      if (reservedCredits > 0) {
        const { error: refundError } = await supabaseAdmin.rpc('refund_voice_ai_credits', {
          p_user_id: userId, p_credits: reservedCredits,
        });
        if (refundError) console.error('[voice-ai] CREDIT REFUND FAILED:', refundError.message);
      }
      return res.status(502).json({ error: 'Audio generation failed. Credits were refunded where possible.' });
    }
  });
  return router;
}
