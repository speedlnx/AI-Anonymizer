import { NextRequest, NextResponse } from 'next/server';
import { buildLiveModelMeta, ModelMeta, SUPPORTED_MODELS } from '@/lib/ai/providers';
import { requireAuth } from '@/lib/server/auth';
import { ApiKeySourcePref, resolveEffectiveApiKey } from '@/lib/server/store';

interface ModelsRequestBody {
  provider?: 'openai' | 'anthropic' | 'mock';
  apiKey?: string;
  apiKeySource?: ApiKeySourcePref;
}

const OPENAI_EXCLUDED_TOKENS = [
  'embedding',
  'whisper',
  'tts',
  'dall-e',
  'moderation',
  'realtime',
  'audio',
  'transcribe',
  'image',
  'search',
  'instruct',
  'babbage',
  'davinci',
];

function isOpenAiChatModel(id: string): boolean {
  const lower = id.toLowerCase();
  if (OPENAI_EXCLUDED_TOKENS.some((tok) => lower.includes(tok))) {
    return false;
  }
  return (
    lower.startsWith('gpt-') ||
    lower.startsWith('chatgpt-') ||
    lower.startsWith('o1') ||
    lower.startsWith('o3') ||
    lower.startsWith('o4')
  );
}

export async function POST(req: NextRequest) {
  const auth = requireAuth(req);
  if (auth.error) return auth.error;

  try {
    const body: ModelsRequestBody = await req.json().catch(() => ({}));
    const provider = body.provider || 'anthropic';
    const apiKeySource: ApiKeySourcePref = body.apiKeySource || 'auto';

    if (provider === 'mock') {
      return NextResponse.json({
        models: SUPPORTED_MODELS.filter((m) => m.provider === 'mock'),
        source: 'static',
        fetchedAt: Date.now(),
      });
    }

    const staticModels = SUPPORTED_MODELS.filter((m) => m.provider === provider);
    const resolved = resolveEffectiveApiKey(auth.user, provider, apiKeySource, body.apiKey);

    if (!resolved.apiKey) {
      return NextResponse.json({
        models: staticModels,
        source: 'static',
        keySourceUsed: 'none',
        warning:
          'Nessuna chiave API configurata per questo provider: mostrati i modelli predefiniti.',
        fetchedAt: Date.now(),
      });
    }

    if (provider === 'anthropic') {
      const res = await fetch('https://api.anthropic.com/v1/models?limit=100', {
        method: 'GET',
        headers: {
          'x-api-key': resolved.apiKey,
          'anthropic-version': '2023-06-01',
        },
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        const errMsg =
          errData.error?.message || `Errore Anthropic (${res.status}): ${res.statusText}`;
        return NextResponse.json({
          models: staticModels,
          source: 'static',
          keySourceUsed: resolved.sourceUsed,
          error: `Impossibile aggiornare i modelli da Anthropic: ${errMsg}`,
          fetchedAt: Date.now(),
        });
      }

      const data = await res.json();
      const rawList = Array.isArray(data.data)
        ? (data.data as Array<{ id?: string; display_name?: string; created_at?: string }>)
        : [];

      const liveModels: ModelMeta[] = rawList
        .filter((m) => typeof m.id === 'string' && m.id.trim().length > 0)
        .map((m) => {
          const id = m.id!.trim();
          const createdNote = m.created_at
            ? ` • Rilascio: ${m.created_at.slice(0, 10)}`
            : '';
          return buildLiveModelMeta(
            id,
            'anthropic',
            m.display_name || id,
            `Modello abilitato sul tuo account Anthropic (${id})${createdNote}`
          );
        });

      return NextResponse.json({
        models: liveModels.length > 0 ? liveModels : staticModels,
        source: liveModels.length > 0 ? 'live' : 'static',
        keySourceUsed: resolved.sourceUsed,
        fetchedAt: Date.now(),
      });
    }

    if (provider === 'openai') {
      const res = await fetch('https://api.openai.com/v1/models', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${resolved.apiKey}`,
        },
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        const errMsg =
          errData.error?.message || `Errore OpenAI (${res.status}): ${res.statusText}`;
        return NextResponse.json({
          models: staticModels,
          source: 'static',
          keySourceUsed: resolved.sourceUsed,
          error: `Impossibile aggiornare i modelli da OpenAI: ${errMsg}`,
          fetchedAt: Date.now(),
        });
      }

      const data = await res.json();
      const rawList = Array.isArray(data.data)
        ? (data.data as Array<{ id?: string; created?: number; owned_by?: string }>)
        : [];

      const liveModels: ModelMeta[] = rawList
        .filter((m) => typeof m.id === 'string' && isOpenAiChatModel(m.id))
        .sort((a, b) => (b.created || 0) - (a.created || 0))
        .slice(0, 30)
        .map((m) => {
          const id = m.id!.trim();
          return buildLiveModelMeta(
            id,
            'openai',
            id,
            `Modello abilitato sul tuo account OpenAI (${id})`
          );
        });

      return NextResponse.json({
        models: liveModels.length > 0 ? liveModels : staticModels,
        source: liveModels.length > 0 ? 'live' : 'static',
        keySourceUsed: resolved.sourceUsed,
        fetchedAt: Date.now(),
      });
    }

    return NextResponse.json({
      models: staticModels,
      source: 'static',
      fetchedAt: Date.now(),
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        models: [],
        source: 'static',
        error: err instanceof Error ? err.message : 'Errore recupero modelli AI.',
        fetchedAt: Date.now(),
      },
      { status: 500 }
    );
  }
}
