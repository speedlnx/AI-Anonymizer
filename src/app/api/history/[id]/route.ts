import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/server/auth';
import { deleteConversation } from '@/lib/server/store';

export async function DELETE(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  const auth = requireAuth(req);
  if (auth.error) return auth.error;

  const { id } = await ctx.params;
  const deleted = await deleteConversation(auth.user.id, id);
  if (!deleted) {
    return NextResponse.json({ error: 'Conversazione non trovata.' }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
