import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/server/auth';
import { deleteUser, toPublicUser, updateUser } from '@/lib/server/store';

export async function PATCH(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  const auth = requireAdmin(req);
  if (auth.error) return auth.error;

  const { id } = await ctx.params;

  try {
    const body = await req.json().catch(() => ({}));
    const updates: Parameters<typeof updateUser>[1] = {};

    if (typeof body.displayName === 'string') updates.displayName = body.displayName;
    if (typeof body.email === 'string') updates.email = body.email;
    if (body.role === 'admin' || body.role === 'user') updates.role = body.role;
    if (typeof body.active === 'boolean') updates.active = body.active;
    if (typeof body.historyEnabled === 'boolean') updates.historyEnabled = body.historyEnabled;
    if (typeof body.mustChangePassword === 'boolean') {
      updates.mustChangePassword = body.mustChangePassword;
    }
    if (typeof body.password === 'string' && body.password.length > 0) {
      updates.password = body.password;
    }

    const updated = await updateUser(id, updates);
    return NextResponse.json({ user: toPublicUser(updated) });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Errore aggiornamento utente.' },
      { status: 400 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  const auth = requireAdmin(req);
  if (auth.error) return auth.error;

  const { id } = await ctx.params;
  if (id === auth.user.id) {
    return NextResponse.json(
      { error: 'Non puoi eliminare il tuo stesso account mentre sei connesso.' },
      { status: 400 }
    );
  }

  try {
    await deleteUser(id);
    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Errore eliminazione utente.' },
      { status: 400 }
    );
  }
}
