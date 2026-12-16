import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/server/auth';
import { getPublicSettings, toPublicUser } from '@/lib/server/store';

export async function GET(req: NextRequest) {
  const auth = requireAuth(req);
  if (auth.error) return auth.error;

  return NextResponse.json({
    user: toPublicUser(auth.user),
    settings: getPublicSettings(),
  });
}
