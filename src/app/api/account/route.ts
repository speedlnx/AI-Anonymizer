import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/server/auth';
import { verifyPassword } from '@/lib/server/crypto';
import { getGlobalSettingsRaw, toPublicUser, updateUser } from '@/lib/server/store';

export async function PATCH(req: NextRequest) {
  const auth = requireAuth(req);
  if (auth.error) return auth.error;

  try {
    const body = await req.json().catch(() => ({}));
    const settings = getGlobalSettingsRaw();
    const user = auth.user;

    const updates: Parameters<typeof updateUser>[1] = {};

    if (typeof body.displayName === 'string') {
      updates.displayName = body.displayName;
    }
    if (typeof body.email === 'string') {
      updates.email = body.email;
    }
    if (
      body.preferredProvider === 'openai' ||
      body.preferredProvider === 'anthropic' ||
      body.preferredProvider === 'mock'
    ) {
      updates.preferredProvider = body.preferredProvider;
    }
    if (typeof body.preferredModel === 'string') {
      updates.preferredModel = body.preferredModel;
    }
    if (Array.isArray(body.excludedCategories)) {
      updates.excludedCategories = body.excludedCategories;
    }
    if (Array.isArray(body.customRules)) {
      updates.customRules = body.customRules;
    }

    if (typeof body.historyEnabled === 'boolean') {
      if (body.historyEnabled && !settings.allowUserHistory && user.role !== 'admin') {
        return NextResponse.json(
          {
            error:
              'Il salvataggio della cronologia è stato disabilitato globalmente dall’amministratore.',
          },
          { status: 403 }
        );
      }
      updates.historyEnabled = body.historyEnabled;
    }

    if (typeof body.newPassword === 'string' && body.newPassword.length > 0) {
      if (user.authSource !== 'local') {
        return NextResponse.json(
          { error: 'La password degli utenti Active Directory / LDAP si gestisce sul dominio.' },
          { status: 400 }
        );
      }
      const currentPassword =
        typeof body.currentPassword === 'string' ? body.currentPassword : '';
      if (!user.passwordHash || !verifyPassword(currentPassword, user.passwordHash)) {
        return NextResponse.json(
          { error: 'La password attuale non è corretta.' },
          { status: 400 }
        );
      }
      if (body.newPassword.length < 6) {
        return NextResponse.json(
          { error: 'La nuova password deve avere almeno 6 caratteri.' },
          { status: 400 }
        );
      }
      updates.password = body.newPassword;
      updates.mustChangePassword = false;
    }

    const updated = await updateUser(user.id, updates);
    return NextResponse.json({ user: toPublicUser(updated) });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Errore aggiornamento profilo.' },
      { status: 400 }
    );
  }
}
