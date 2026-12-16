import { NextRequest, NextResponse } from 'next/server';
import { signSessionToken, verifySessionToken } from './crypto';
import { getSessionAndUser, UserRecord } from './store';

export const SESSION_COOKIE_NAME = 'ai_anon_session';
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 giorni

export function getAuthenticatedUser(
  req: NextRequest
): { user: UserRecord; sessionId: string } | null {
  const rawCookie = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!rawCookie) return null;

  const sessionId = verifySessionToken(rawCookie);
  if (!sessionId) return null;

  const resolved = getSessionAndUser(sessionId);
  if (!resolved) return null;

  return { user: resolved.user, sessionId: resolved.session.id };
}

export function requireAuth(
  req: NextRequest
): { user: UserRecord; sessionId: string; error?: never } | { error: NextResponse; user?: never; sessionId?: never } {
  const auth = getAuthenticatedUser(req);
  if (!auth) {
    return {
      error: NextResponse.json(
        { error: 'Autenticazione richiesta. Effettua nuovamente il login.' },
        { status: 401 }
      ),
    };
  }
  return auth;
}

export function requireAdmin(
  req: NextRequest
): { user: UserRecord; sessionId: string; error?: never } | { error: NextResponse; user?: never; sessionId?: never } {
  const auth = requireAuth(req);
  if (auth.error) return auth;
  if (auth.user.role !== 'admin') {
    return {
      error: NextResponse.json(
        { error: 'Accesso negato: privilegi di amministratore richiesti.' },
        { status: 403 }
      ),
    };
  }
  return auth;
}

export function setSessionCookie(res: NextResponse, req: NextRequest, sessionId: string): void {
  const signed = signSessionToken(sessionId);
  const isHttps =
    req.nextUrl.protocol === 'https:' ||
    req.headers.get('x-forwarded-proto')?.split(',')[0].trim() === 'https';

  res.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: signed,
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttps,
    path: '/',
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });
}

export function clearSessionCookie(res: NextResponse): void {
  res.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: '',
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}
