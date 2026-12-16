import { NextResponse } from 'next/server';
import { getPublicSettings } from '@/lib/server/store';

export async function GET() {
  const settings = getPublicSettings();
  return NextResponse.json({
    ldapEnabled: settings.ldapEnabled,
  });
}
