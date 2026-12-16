import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/server/auth';
import {
  getAdminSettingsView,
  updateGlobalSettings,
  UpdateSettingsInput,
} from '@/lib/server/store';

export async function GET(req: NextRequest) {
  const auth = requireAdmin(req);
  if (auth.error) return auth.error;

  return NextResponse.json({ settings: getAdminSettingsView() });
}

export async function PUT(req: NextRequest) {
  const auth = requireAdmin(req);
  if (auth.error) return auth.error;

  try {
    const body = await req.json().catch(() => ({}));
    const input: UpdateSettingsInput = {};

    if (Array.isArray(body.excludedCategories)) {
      input.excludedCategories = body.excludedCategories;
    }
    if (typeof body.allowUserApiKeys === 'boolean') {
      input.allowUserApiKeys = body.allowUserApiKeys;
    }
    if (typeof body.allowUserHistory === 'boolean') {
      input.allowUserHistory = body.allowUserHistory;
    }
    if (body.globalApiKeys && typeof body.globalApiKeys === 'object') {
      input.globalApiKeys = {};
      if (body.globalApiKeys.openai !== undefined) {
        input.globalApiKeys.openai =
          typeof body.globalApiKeys.openai === 'string' ? body.globalApiKeys.openai : null;
      }
      if (body.globalApiKeys.anthropic !== undefined) {
        input.globalApiKeys.anthropic =
          typeof body.globalApiKeys.anthropic === 'string' ? body.globalApiKeys.anthropic : null;
      }
    }
    if (body.ldap && typeof body.ldap === 'object') {
      input.ldap = {
        enabled:
          typeof body.ldap.enabled === 'boolean' ? body.ldap.enabled : undefined,
        url: typeof body.ldap.url === 'string' ? body.ldap.url.trim() : undefined,
        baseDN: typeof body.ldap.baseDN === 'string' ? body.ldap.baseDN.trim() : undefined,
        bindDN: typeof body.ldap.bindDN === 'string' ? body.ldap.bindDN.trim() : undefined,
        userSearchFilter:
          typeof body.ldap.userSearchFilter === 'string'
            ? body.ldap.userSearchFilter.trim()
            : undefined,
        adminGroupDN:
          typeof body.ldap.adminGroupDN === 'string' ? body.ldap.adminGroupDN.trim() : undefined,
        allowedGroupDN:
          typeof body.ldap.allowedGroupDN === 'string'
            ? body.ldap.allowedGroupDN.trim()
            : undefined,
        defaultDomain:
          typeof body.ldap.defaultDomain === 'string' ? body.ldap.defaultDomain.trim() : undefined,
        tlsRejectUnauthorized:
          typeof body.ldap.tlsRejectUnauthorized === 'boolean'
            ? body.ldap.tlsRejectUnauthorized
            : undefined,
        autoCreateUsers:
          typeof body.ldap.autoCreateUsers === 'boolean'
            ? body.ldap.autoCreateUsers
            : undefined,
        bindPassword:
          typeof body.ldap.bindPassword === 'string' || body.ldap.bindPassword === null
            ? body.ldap.bindPassword
            : undefined,
        clearBindPassword: Boolean(body.ldap.clearBindPassword),
      };
    }

    const updated = await updateGlobalSettings(input);
    return NextResponse.json({ settings: updated });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Errore salvataggio impostazioni.' },
      { status: 400 }
    );
  }
}
