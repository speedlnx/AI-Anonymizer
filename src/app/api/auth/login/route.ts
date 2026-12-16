import { NextRequest, NextResponse } from 'next/server';
import { verifyPassword } from '@/lib/server/crypto';
import { authenticateLdapUser } from '@/lib/server/ldap';
import {
  SESSION_TTL_MS,
  setSessionCookie,
} from '@/lib/server/auth';
import {
  createSession,
  getGlobalSettingsRaw,
  getPublicSettings,
  getUserByUsername,
  toPublicUser,
  updateUser,
  upsertLdapUser,
} from '@/lib/server/store';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const mode = body.mode === 'local' || body.mode === 'ldap' ? body.mode : 'auto';

    if (!username || !password) {
      return NextResponse.json(
        { error: 'Inserisci username e password.' },
        { status: 400 }
      );
    }

    const settings = getGlobalSettingsRaw();
    const existingLocal = getUserByUsername(username);

    let authenticatedUser = null;

    // 1. Determine authentication path
    const tryLocal =
      mode === 'local' ||
      (mode === 'auto' && existingLocal && existingLocal.authSource === 'local');

    if (tryLocal) {
      if (!existingLocal || existingLocal.authSource !== 'local') {
        return NextResponse.json(
          { error: 'Credenziali non valide.' },
          { status: 401 }
        );
      }
      if (!existingLocal.active) {
        return NextResponse.json(
          { error: 'Account disabilitato. Contatta l’amministratore.' },
          { status: 403 }
        );
      }
      if (!existingLocal.passwordHash || !verifyPassword(password, existingLocal.passwordHash)) {
        return NextResponse.json(
          { error: 'Credenziali non valide.' },
          { status: 401 }
        );
      }
      authenticatedUser = await updateUser(existingLocal.id, { lastLoginAt: Date.now() });
    } else if (settings.ldap.enabled && (mode === 'ldap' || mode === 'auto')) {
      try {
        const profile = await authenticateLdapUser(username, password, settings.ldap);
        authenticatedUser = await upsertLdapUser({
          username: profile.username,
          displayName: profile.displayName,
          email: profile.email,
          role: profile.role,
          autoCreate: settings.ldap.autoCreateUsers,
        });
      } catch (ldapErr: unknown) {
        const msg =
          ldapErr instanceof Error
            ? ldapErr.message
            : 'Autenticazione Active Directory / LDAP non riuscita.';
        return NextResponse.json({ error: msg }, { status: 401 });
      }
    } else {
      return NextResponse.json(
        { error: 'Credenziali non valide.' },
        { status: 401 }
      );
    }

    const session = await createSession(authenticatedUser.id, SESSION_TTL_MS);
    const res = NextResponse.json({
      user: toPublicUser(authenticatedUser),
      settings: getPublicSettings(),
    });
    setSessionCookie(res, req, session.id);
    return res;
  } catch (err: unknown) {
    console.error('Login error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Errore durante il login.' },
      { status: 500 }
    );
  }
}
