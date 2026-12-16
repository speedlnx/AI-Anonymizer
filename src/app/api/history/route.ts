import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/server/auth';
import {
  addConversation,
  clearUserConversations,
  getGlobalSettingsRaw,
  listUserConversations,
} from '@/lib/server/store';

export async function GET(req: NextRequest) {
  const auth = requireAuth(req);
  if (auth.error) return auth.error;

  const conversations = listUserConversations(auth.user.id);
  return NextResponse.json({
    conversations,
    historyEnabled: auth.user.historyEnabled,
  });
}

export async function POST(req: NextRequest) {
  const auth = requireAuth(req);
  if (auth.error) return auth.error;

  const settings = getGlobalSettingsRaw();
  if (!settings.allowUserHistory && auth.user.role !== 'admin') {
    return NextResponse.json(
      { error: 'La cronologia è disabilitata dalle policy globali.' },
      { status: 403 }
    );
  }
  if (!auth.user.historyEnabled) {
    return NextResponse.json(
      { error: 'Il salvataggio della cronologia non è attivo per questo account.' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json().catch(() => ({}));
    if (
      typeof body.originalPrompt !== 'string' ||
      typeof body.anonymizedPrompt !== 'string' ||
      typeof body.rawAiResponse !== 'string' ||
      typeof body.restoredAiResponse !== 'string'
    ) {
      return NextResponse.json({ error: 'Payload conversazione incompleto.' }, { status: 400 });
    }

    const saved = await addConversation({
      userId: auth.user.id,
      title: typeof body.title === 'string' ? body.title : undefined,
      provider:
        body.provider === 'openai' || body.provider === 'anthropic' ? body.provider : 'mock',
      model: typeof body.model === 'string' ? body.model : 'mock-ai-assistant',
      originalPrompt: body.originalPrompt,
      anonymizedPrompt: body.anonymizedPrompt,
      rawAiResponse: body.rawAiResponse,
      restoredAiResponse: body.restoredAiResponse,
      mappingsCount: typeof body.mappingsCount === 'number' ? body.mappingsCount : 0,
      tokensUsed: {
        promptTokens: Number(body.tokensUsed?.promptTokens || 0),
        completionTokens: Number(body.tokensUsed?.completionTokens || 0),
        totalTokens: Number(body.tokensUsed?.totalTokens || 0),
        cachedTokens:
          body.tokensUsed?.cachedTokens !== undefined
            ? Number(body.tokensUsed.cachedTokens)
            : undefined,
      },
    });

    return NextResponse.json({ conversation: saved }, { status: 201 });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Errore salvataggio conversazione.' },
      { status: 400 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const auth = requireAuth(req);
  if (auth.error) return auth.error;

  const deletedCount = await clearUserConversations(auth.user.id);
  return NextResponse.json({ ok: true, deletedCount });
}
