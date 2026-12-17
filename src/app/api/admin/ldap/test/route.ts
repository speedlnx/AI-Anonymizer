import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/server/auth';
import { authenticateLdapUser, diagnoseLdapError, testLdapConnection } from '@/lib/server/ldap';
import { DEFAULT_LDAP_FILTER, getGlobalSettingsRaw, LdapConfig } from '@/lib/server/store';

export async function POST(req: NextRequest) {
  const auth = requireAdmin(req);
  if (auth.error) return auth.error;

  try {
    const body = await req.json().catch(() => ({}));
    const saved = getGlobalSettingsRaw().ldap;
    const incoming = (body.ldap || {}) as Partial<LdapConfig> & { bindPassword?: string };

    const effectiveConfig: LdapConfig = {
      enabled: true,
      url: typeof incoming.url === 'string' ? incoming.url.trim() : saved.url,
      baseDN: typeof incoming.baseDN === 'string' ? incoming.baseDN.trim() : saved.baseDN,
      bindDN: typeof incoming.bindDN === 'string' ? incoming.bindDN.trim() : saved.bindDN,
      bindPasswordEnc: saved.bindPasswordEnc,
      userSearchFilter:
        typeof incoming.userSearchFilter === 'string' && incoming.userSearchFilter.trim()
          ? incoming.userSearchFilter.trim()
          : saved.userSearchFilter || DEFAULT_LDAP_FILTER,
      adminGroupDN:
        typeof incoming.adminGroupDN === 'string'
          ? incoming.adminGroupDN.trim()
          : saved.adminGroupDN,
      allowedGroupDN:
        typeof incoming.allowedGroupDN === 'string'
          ? incoming.allowedGroupDN.trim()
          : saved.allowedGroupDN,
      defaultDomain:
        typeof incoming.defaultDomain === 'string'
          ? incoming.defaultDomain.trim()
          : saved.defaultDomain,
      tlsRejectUnauthorized:
        typeof incoming.tlsRejectUnauthorized === 'boolean'
          ? incoming.tlsRejectUnauthorized
          : saved.tlsRejectUnauthorized,
      autoCreateUsers:
        typeof incoming.autoCreateUsers === 'boolean'
          ? incoming.autoCreateUsers
          : saved.autoCreateUsers,
    };

    const overrideBindPassword =
      typeof incoming.bindPassword === 'string' && incoming.bindPassword.trim()
        ? incoming.bindPassword.trim()
        : undefined;

    if (body.mode === 'user') {
      const testUsername = typeof body.testUsername === 'string' ? body.testUsername.trim() : '';
      const testPassword = typeof body.testPassword === 'string' ? body.testPassword : '';
      if (!testUsername || !testPassword) {
        return NextResponse.json(
          { ok: false, message: 'Inserisci username e password di test Active Directory.' },
          { status: 400 }
        );
      }

      try {
        const profile = await authenticateLdapUser(
          testUsername,
          testPassword,
          effectiveConfig,
          overrideBindPassword
        );

        return NextResponse.json({
          ok: true,
          message: `Autenticazione riuscita per "${profile.displayName}" (${profile.username})! Ruolo assegnato: ${profile.role.toUpperCase()}.`,
          profile,
        });
      } catch (userErr: unknown) {
        const errWithHint = userErr as Error & { diagnosticHint?: string; rawMessage?: string };
        const diag = diagnoseLdapError(userErr, effectiveConfig);
        const rawSuffix = errWithHint.rawMessage ? ` (${errWithHint.rawMessage})` : '';
        return NextResponse.json(
          {
            ok: false,
            message: `${errWithHint.message || 'Test utente LDAP fallito.'}${rawSuffix}`,
            details: errWithHint.diagnosticHint || diag.hint,
          },
          { status: 400 }
        );
      }
    }

    const result = await testLdapConnection(effectiveConfig, overrideBindPassword);
    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        ok: false,
        message: err instanceof Error ? err.message : 'Test LDAP fallito.',
      },
      { status: 400 }
    );
  }
}
