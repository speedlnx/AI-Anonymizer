import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/server/auth';
import { createUser, listUsers } from '@/lib/server/store';

export async function GET(req: NextRequest) {
  const auth = requireAdmin(req);
  if (auth.error) return auth.error;

  return NextResponse.json({ users: listUsers() });
}

export async function POST(req: NextRequest) {
  const auth = requireAdmin(req);
  if (auth.error) return auth.error;

  try {
    const body = await req.json().catch(() => ({}));
    const username = typeof body.username === 'string' ? body.username : '';
    const displayName = typeof body.displayName === 'string' ? body.displayName : undefined;
    const email = typeof body.email === 'string' ? body.email : undefined;
    const role = body.role === 'admin' ? 'admin' : 'user';
    const authSource = body.authSource === 'ldap' ? 'ldap' : 'local';
    const password = typeof body.password === 'string' ? body.password : undefined;
    const historyEnabled = Boolean(body.historyEnabled);
    const mustChangePassword =
      authSource === 'local' && body.mustChangePassword !== undefined
        ? Boolean(body.mustChangePassword)
        : false;

    const created = await createUser({
      username,
      displayName,
      email,
      role,
      authSource,
      password,
      active: true,
      historyEnabled,
      mustChangePassword,
    });

    return NextResponse.json({ user: created }, { status: 201 });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Errore creazione utente.' },
      { status: 400 }
    );
  }
}
