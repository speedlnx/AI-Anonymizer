import { NextRequest, NextResponse } from 'next/server';
import { clearSessionCookie, getAuthenticatedUser } from '@/lib/server/auth';
import { deleteSession } from '@/lib/server/store';

export async function POST(req: NextRequest) {
  const auth = getAuthenticatedUser(req);
  if (auth) {
    await deleteSession(auth.sessionId);
  }
  const res = NextResponse.json({ ok: true });
  clearSessionCookie(res);
  return res;
}
