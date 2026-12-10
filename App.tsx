import { useEffect, useMemo, useState } from 'react';
import { createClient, type Session } from '@supabase/supabase-js';
import { AudioLines, Download, FileText, History, LogOut, Mic2, Sparkles, UploadCloud, Volume2 } from 'lucide-react';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
const apiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined || 'https://megavallia.onrender.com').replace(/\/$/, '');
const supabase = supabaseUrl && supabaseAnonKey ? createClient(supabaseUrl, supabaseAnonKey) : null;

const LANGUAGES = [
  { code: 'en-US', label: 'English (United States)' },
  { code: 'en-GB', label: 'English (United Kingdom)' },
  { code: 'sw-KE', label: 'Kiswahili (Kenya)' },
  { code: 'af-ZA', label: 'Afrikaans' },
  { code: 'fr-FR', label: 'French' },
  { code: 'ar-XA', label: 'Arabic' },
  { code: 'pt-PT', label: 'Portuguese' },
];

type Voice = { name: string; languageCodes: string[]; ssmlGender: string };
type Generation = { id: string; character_count: number; credits_charged: number; language_code: string; voice_name: string; created_at: string };

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [script, setScript] = useState('');
  const [language, setLanguage] = useState('en-US');
  const [voices, setVoices] = useState<Voice[]>([]);
  const [voice, setVoice] = useState('');
  const [speed, setSpeed] = useState('1');
  const [balance, setBalance] = useState<number | null>(null);
  const [history, setHistory] = useState<Generation[]>([]);
  const [audioUrl, setAudioUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');

  const characterCount = useMemo(() => Array.from(script).length, [script]);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) return;
    void refreshAccount();
  }, [session]);

  useEffect(() => {
    if (!session) return;
    void loadVoices(language);
  }, [language, session]);

  useEffect(() => () => { if (audioUrl) URL.revokeObjectURL(audioUrl); }, [audioUrl]);

  async function api(path: string, init: RequestInit = {}) {
    if (!session?.access_token) throw new Error('Please sign in again.');
    const response = await fetch(`${apiBase}/api/voice-ai${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${session.access_token}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...init.headers },
    });
    if (!response.ok) {
      let message = 'Request failed. Please try again.';
      try { message = (await response.json()).error || message; } catch { /* provider may return non-JSON */ }
      throw new Error(message);
    }
    return response;
  }

  async function refreshAccount() {
    try {
      const [b, h] = await Promise.all([api('/balance'), api('/history')]);
      const balanceData = await b.json();
      const historyData = await h.json();
      setBalance(balanceData.balance);
      setHistory(historyData.generations || []);
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Could not load account.'); }
  }

  async function loadVoices(code: string) {
    setVoices([]);
    setVoice('');
    try {
      const response = await api(`/voices?languageCode=${encodeURIComponent(code)}`);
      const data = await response.json();
      const list: Voice[] = data.voices || [];
      setVoices(list);
      if (list.length) setVoice(list[0].name);
      else setNotice('No voices were returned for this language. Try another language.');
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Could not load voices.'); }
  }

  async function authenticate(event: React.FormEvent) {
    event.preventDefault();
    if (!supabase) return setNotice('App setup is incomplete. Add the Supabase frontend environment variables.');
    setBusy(true); setNotice('');
    try {
      const result = mode === 'signup'
        ? await supabase.auth.signUp({ email, password })
        : await supabase.auth.signInWithPassword({ email, password });
      if (result.error) throw result.error;
      if (mode === 'signup' && !result.data.session) setNotice('Check your email to confirm your account, then sign in.');
      else setNotice('Signed in successfully.');
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Could not sign in.'); }
    finally { setBusy(false); }
  }

  async function generate() {
    if (!script.trim()) return setNotice('Paste or upload a script first.');
    if (!voice) return setNotice('Choose an available voice.');
    setBusy(true); setNotice('');
    try {
      const response = await api('/generate', { method: 'POST', body: JSON.stringify({ text: script, languageCode: language, voiceName: voice, speakingRate: Number(speed) }) });
      const blob = await response.blob();
      if (!blob.size) throw new Error('The speech provider returned an empty audio file.');
      const nextUrl = URL.createObjectURL(blob);
      setAudioUrl((old) => { if (old) URL.revokeObjectURL(old); return nextUrl; });
      setNotice('Your voiceover is ready. Preview it or download the MP3.');
      await refreshAccount();
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Audio generation failed.'); await refreshAccount(); }
    finally { setBusy(false); }
  }

  async function uploadText(file?: File) {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.txt')) return setNotice('For now, upload a plain .txt script.');
    if (file.size > 4500) return setNotice('This first version supports text files up to 4,500 bytes. Split a longer script.');
    setScript(await file.text());
    setNotice(`Loaded ${file.name}.`);
  }

  if (!session) return (
    <main className="auth-wrap">
      <section className="auth-card">
        <div className="brand"><span>MEGA</span>VALLIA <b>VOICE AI</b></div>
        <div className="auth-icon"><AudioLines size={28}/></div>
        <p className="eyebrow">YOUR WORDS, YOUR VOICE</p>
        <h1>Give your script a voice.</h1>
        <p>Sign in with your existing Megavallia account to create voiceovers.</p>
        <form onSubmit={authenticate}>
          <label>Email address<input type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} required /></label>
          <label>Password<input type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} minLength={6} value={password} onChange={e => setPassword(e.target.value)} required /></label>
          <button className="primary" disabled={busy}>{busy ? 'Please wait…' : mode === 'signup' ? 'Create account' : 'Sign in'}</button>
        </form>
        <button className="text-button" onClick={() => setMode(mode === 'signin' ? 'signup' : 'signin')}>{mode === 'signin' ? 'New to Megavallia? Create an account' : 'Already registered? Sign in'}</button>
        {!supabase && <p className="notice">Setup needed: configure the Supabase URL and public/anon key on the hosting service.</p>}
        {notice && <p className="notice">{notice}</p>}
      </section>
    </main>
  );

  return (
    <main className="app-shell">
      <header>
        <div className="brand"><span>MEGA</span>VALLIA <b>VOICE AI</b></div>
        <div className="account"><span>{session.user.email}</span><button className="ghost" onClick={() => supabase?.auth.signOut()}><LogOut size={15}/> Sign out</button></div>
      </header>
      <section className="hero">
        <div><p className="eyebrow">AI AUDIO STUDIO · BUILT FOR EVERY VOICE</p><h1>Your script.<br/><em>Sound incredible.</em></h1><p className="sub">Create clear voiceovers for videos, stories, learning and business — including African language support.</p></div>
        <div className="credit-card"><span>AVAILABLE CHARACTERS</span><strong>{balance === null ? '—' : balance.toLocaleString()}</strong><small>Starter credits · usage depends on voice</small></div>
      </section>
      <section className="workspace">
        <div className="editor-panel">
          <div className="panel-heading"><h2><FileText size={19}/> Script editor</h2><label className="upload"><UploadCloud size={15}/> Upload .txt<input type="file" accept=".txt,text/plain" onChange={e => void uploadText(e.target.files?.[0])}/></label></div>
          <textarea value={script} onChange={e => setScript(e.target.value)} placeholder="Paste your script here…&#10;&#10;A great story begins with a voice." maxLength={4500}/>
          <div className="editor-foot"><span>{characterCount.toLocaleString()} characters</span><span>Up to 4,500 characters per generation</span></div>
        </div>
        <aside className="settings-panel">
          <h2><Sparkles size={18}/> Voice settings</h2>
          <label>Language<select value={language} onChange={e => setLanguage(e.target.value)}>{LANGUAGES.map(item => <option key={item.code} value={item.code}>{item.label}</option>)}</select></label>
          <label>Voice<select value={voice} onChange={e => setVoice(e.target.value)} disabled={!voices.length}>{voices.map(item => <option key={item.name} value={item.name}>{item.name.replace(`${language}-`, '')} · {item.ssmlGender.toLowerCase()}</option>)}</select></label>
          <label>Speaking speed<select value={speed} onChange={e => setSpeed(e.target.value)}><option value="0.8">Slow · 0.8×</option><option value="0.9">Relaxed · 0.9×</option><option value="1">Normal · 1×</option><option value="1.1">Fast · 1.1×</option><option value="1.2">Faster · 1.2×</option></select></label>
          <button className="primary generate" disabled={busy || !voice || !script.trim()} onClick={() => void generate()}><Mic2 size={17}/>{busy ? 'Creating your voice…' : 'Generate voiceover'}<span>→</span></button>
          <p className="fineprint">Generation uses character credits. Provider availability and voice quality can vary by language.</p>
        </aside>
      </section>
      {audioUrl && <section className="result-panel"><div><p className="eyebrow">GENERATION COMPLETE</p><h2><Volume2 size={19}/> Your voiceover</h2></div><audio controls src={audioUrl}/><a className="download" href={audioUrl} download="megavallia-voiceover.mp3"><Download size={16}/> Download MP3</a></section>}
      <section className="history-panel"><h2><History size={18}/> Recent generations</h2>{history.length ? history.map(item => <div className="history-row" key={item.id}><span>{LANGUAGES.find(l => l.code === item.language_code)?.label || item.language_code}</span><span>{item.character_count.toLocaleString()} characters · {item.credits_charged.toLocaleString()} credits</span><time>{new Date(item.created_at).toLocaleString()}</time></div>) : <p className="empty">Your completed generations will appear here. Scripts and audio are not saved in this first version.</p>}</section>
      {notice && <button className="toast" onClick={() => setNotice('')}>{notice} · dismiss</button>}
      <footer>MEGAVALLIA VOICE AI · A Megavallia product</footer>
    </main>
  );
}
