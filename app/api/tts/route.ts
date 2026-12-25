import { requireUser } from '@/lib/server/auth';

type ReplyLanguage = 'english' | 'hindi' | 'hinglish';
type Voice = { id?: string; language_code?: string; accent?: string };
type VoiceList = { voices?: Voice[] };
type AudioPart = { type?: string; data?: string };
type Interaction = { steps?: { content?: AudioPart[] }[]; output_audio?: { data?: string }; error?: { message?: string } };

const MODEL = 'gemini-3.8-flash-lite-tts';
const API_ROOT = 'https://generativelanguage.googleapis.com/v1beta';
const voiceCache = new Map<string, { id: string; regional: boolean }>();

async function chooseVoice(apiKey: string, language: ReplyLanguage) {
  const locale = language === 'hindi' ? 'hi-IN' : 'en-IN';
  const cached = voiceCache.get(locale);
  if (cached) return cached;

  try {
    const url = new URL(`${API_ROOT}/voices`);
    url.searchParams.set('language_code', locale);
    url.searchParams.set('type', 'prebuilt');
    url.searchParams.set('page_size', '100');
    const response = await fetch(url, {
      headers: { 'x-goog-api-key': apiKey },
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
    if (response.ok) {
      const listing = await response.json() as VoiceList;
      const voices = listing.voices ?? [];
      const preferred = voices.find((voice) => voice.id && /indian/i.test(voice.accent ?? ''))
        ?? voices.find((voice) => voice.id && voice.language_code?.toLowerCase() === locale.toLowerCase());
      if (preferred?.id) {
        const selected = { id: preferred.id, regional: true };
        voiceCache.set(locale, selected);
        return selected;
      }
    }
  } catch {
    // The standard Google voice below still provides spoken audio.
  }

  return { id: 'Kore', regional: false };
}

export async function POST(request: Request) {
  try {
    await requireUser(request);
    const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    if (!apiKey) return Response.json({ error: 'Google API key is not configured for voice replies.' }, { status: 503 });

    const body = await request.json() as { text?: unknown; language?: unknown };
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    const language: ReplyLanguage = body.language === 'hindi' || body.language === 'hinglish' ? body.language : 'english';
    if (!text || text.length > 1800) {
      return Response.json({ error: 'Voice reply text must be between 1 and 1800 characters.' }, { status: 400 });
    }

    const voice = await chooseVoice(apiKey, language);
    const response = await fetch(`${API_ROOT}/interactions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        model: MODEL,
        input: [{ type: 'user_input', content: [{ type: 'text', text, annotations: [{ type: 'speech_metadata', style: 'warm and conversational' }] }] }],
        response_format: { type: 'audio' },
        generation_config: { speech_config: [{ voice: voice.id }] },
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(45000),
    });
    const result = await response.json() as Interaction;
    if (!response.ok) {
      return Response.json({ error: result.error?.message || 'Google voice generation failed.' }, { status: 502 });
    }

    const audio = result.output_audio?.data
      ?? result.steps?.flatMap((step) => step.content ?? []).findLast((part) => part.type === 'audio')?.data;
    if (!audio) return Response.json({ error: 'Google returned no voice audio.' }, { status: 502 });
    const bytes = Uint8Array.from(Buffer.from(audio, 'base64'));
    if (bytes.length < 44 || String.fromCharCode(...bytes.slice(0, 4)) !== 'RIFF') {
      return Response.json({ error: 'Google returned an unsupported audio format.' }, { status: 502 });
    }
    return new Response(bytes.buffer, {
      headers: {
        'Content-Type': 'audio/wav',
        'Content-Length': String(bytes.byteLength),
        'Cache-Control': 'no-store',
        'X-Voice-Accent': voice.regional ? 'indian' : 'standard',
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Voice generation failed.';
    return Response.json({ error: message }, { status: message.includes('UNAUTHORIZED') ? 401 : 500 });
  }
}
