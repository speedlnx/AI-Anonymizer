import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/server/auth';
import { getGlobalSettingsRaw, toPublicUser, updateUserApiKeys } from '@/lib/server/store';

export async function PUT(req: NextRequest) {
  const auth = requireAuth(req);
  if (auth.error) return auth.error;

  const settings = getGlobalSettingsRaw();
  if (!settings.allowUserApiKeys && auth.user.role !== 'admin') {
    return NextResponse.json(
      {
        error:
          'Il salvataggio di chiavi API personali è disabilitato dalle policy globali. Verranno usate le chiavi aziendali.',
      },
      { status: 403 }
    );
  }

  try {
    const body = await req.json().catch(() => ({}));
    const payload: { openai?: string | null; anthropic?: string | null } = {};

    if (body.openai !== undefined) {
      payload.openai = typeof body.openai === 'string' ? body.openai : null;
    }
    if (body.anthropic !== undefined) {
      payload.anthropic = typeof body.anthropic === 'string' ? body.anthropic : null;
    }

    const updated = await updateUserApiKeys(auth.user.id, payload);
    return NextResponse.json({ user: toPublicUser(updated) });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Errore salvataggio chiavi personali.' },
      { status: 400 }
    );
  }
}
