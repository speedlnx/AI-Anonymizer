import { Client } from 'ldapts';
import { decryptSecret } from './crypto';
import { DEFAULT_LDAP_FILTER, LdapConfig, UserRole } from './store';

/**
 * Escapes LDAP filter special characters per RFC 4515 to prevent LDAP injection.
 */
export function escapeLdapFilter(input: string): string {
  return input
    .replace(/\\/g, '\\5c')
    .replace(/\*/g, '\\2a')
    .replace(/\(/g, '\\28')
    .replace(/\)/g, '\\29')
    .replace(/\0/g, '\\00');
}

function normalizeAttrStrings(val: unknown): string[] {
  if (!val) return [];
  if (Array.isArray(val)) {
    return val.map((v) => (Buffer.isBuffer(v) ? v.toString('utf8') : String(v)));
  }
  return [Buffer.isBuffer(val) ? val.toString('utf8') : String(val)];
}

function getFirstAttrString(val: unknown): string {
  const list = normalizeAttrStrings(val);
  return list[0] || '';
}

function createLdapClient(ldap: LdapConfig): Client {
  const url = (ldap.url || '').trim();
  if (!url || (!url.startsWith('ldap://') && !url.startsWith('ldaps://'))) {
    throw new Error('URL server LDAP non valido. Deve iniziare con ldap:// oppure ldaps://');
  }

  return new Client({
    url,
    timeout: 8000,
    connectTimeout: 8000,
    tlsOptions: {
      rejectUnauthorized: ldap.tlsRejectUnauthorized !== false,
    },
  });
}

function hasGroupMatch(memberOfList: string[], targetGroupDN: string): boolean {
  const target = targetGroupDN.trim().toLowerCase();
  if (!target) return false;
  return memberOfList.some((g) => g.trim().toLowerCase() === target);
}

function resolveBindPassword(ldap: LdapConfig, overrideBindPassword?: string): string {
  if (overrideBindPassword !== undefined && overrideBindPassword !== '') {
    return overrideBindPassword;
  }
  if (ldap.bindPasswordEnc) {
    return decryptSecret(ldap.bindPasswordEnc);
  }
  return '';
}

export interface LdapConnectionTestResult {
  ok: boolean;
  message: string;
  details?: string;
}

export async function testLdapConnection(
  ldap: LdapConfig,
  overrideBindPassword?: string
): Promise<LdapConnectionTestResult> {
  const client = createLdapClient(ldap);
  const bindPassword = resolveBindPassword(ldap, overrideBindPassword);

  try {
    if (!ldap.bindDN?.trim()) {
      // Test TCP/TLS reachability + anonymous/RootDSE query if no Bind DN configured
      await client.search('', {
        scope: 'base',
        filter: '(objectClass=*)',
        attributes: ['defaultNamingContext', 'dnsHostName'],
      });
      return {
        ok: true,
        message: 'Connessione al server LDAP riuscita (modalità Direct Bind senza Bind DN di servizio).',
      };
    }

    await client.bind(ldap.bindDN.trim(), bindPassword);

    if (ldap.baseDN?.trim()) {
      await client.search(ldap.baseDN.trim(), {
        scope: 'base',
        filter: '(objectClass=*)',
        attributes: ['distinguishedName', 'name'],
      });
    }

    return {
      ok: true,
      message: ldap.baseDN?.trim()
        ? `Connessione riuscita, Bind DN autenticato e Base DN "${ldap.baseDN.trim()}" verificato.`
        : 'Connessione riuscita e Bind DN autenticato correttamente.',
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Errore sconosciuto di connessione LDAP';
    return {
      ok: false,
      message: `Connessione LDAP fallita: ${msg}`,
    };
  } finally {
    try {
      await client.unbind();
    } catch {
      // ignore unbind errors
    }
  }
}

export interface LdapAuthenticatedProfile {
  username: string;
  displayName: string;
  email: string;
  dn: string;
  role: UserRole;
  groups: string[];
}

export async function authenticateLdapUser(
  rawUsername: string,
  password: string,
  ldap: LdapConfig,
  overrideBindPassword?: string
): Promise<LdapAuthenticatedProfile> {
  const usernameInput = rawUsername.trim();
  if (!usernameInput || !password) {
    throw new Error('Username e password sono obbligatori.');
  }

  const escapedUser = escapeLdapFilter(usernameInput);
  const filterTemplate = (ldap.userSearchFilter || DEFAULT_LDAP_FILTER).trim();
  const filter = filterTemplate.includes('{{username}}')
    ? filterTemplate.replace(/\{\{username\}\}/g, escapedUser)
    : `(&(objectClass=user)(sAMAccountName=${escapedUser}))`;

  const bindDN = (ldap.bindDN || '').trim();
  const baseDN = (ldap.baseDN || '').trim();

  // Mode A: Service Account Bind -> Search User DN -> User Bind
  if (bindDN) {
    if (!baseDN) {
      throw new Error('Base DN mancante nella configurazione LDAP.');
    }
    const serviceClient = createLdapClient(ldap);
    const servicePwd = resolveBindPassword(ldap, overrideBindPassword);
    let entry: Record<string, unknown> | null = null;

    try {
      await serviceClient.bind(bindDN, servicePwd);
      const result = await serviceClient.search(baseDN, {
        scope: 'sub',
        filter,
        attributes: [
          'dn',
          'distinguishedName',
          'sAMAccountName',
          'userPrincipalName',
          'cn',
          'displayName',
          'mail',
          'memberOf',
          'userAccountControl',
        ],
        sizeLimit: 5,
      });

      if (!result.searchEntries || result.searchEntries.length === 0) {
        throw new Error('Credenziali Active Directory non valide.');
      }
      entry = result.searchEntries[0] as Record<string, unknown>;
    } finally {
      try {
        await serviceClient.unbind();
      } catch {
        // ignore
      }
    }

    const userDN = getFirstAttrString(entry.dn || entry.distinguishedName);
    if (!userDN) {
      throw new Error('Impossibile determinare il Distinguished Name (DN) dell’utente AD.');
    }

    // Check AD userAccountControl ACCOUNTDISABLE flag (0x2)
    const uacRaw = getFirstAttrString(entry.userAccountControl);
    if (uacRaw) {
      const uac = parseInt(uacRaw, 10);
      if (!Number.isNaN(uac) && (uac & 0x2) !== 0) {
        throw new Error('Account Active Directory disabilitato.');
      }
    }

    // Verify user's password via dedicated bind
    const userClient = createLdapClient(ldap);
    try {
      await userClient.bind(userDN, password);
    } catch {
      throw new Error('Credenziali Active Directory non valide.');
    } finally {
      try {
        await userClient.unbind();
      } catch {
        // ignore
      }
    }

    const memberOf = normalizeAttrStrings(entry.memberOf);
    if (ldap.allowedGroupDN?.trim() && !hasGroupMatch(memberOf, ldap.allowedGroupDN)) {
      throw new Error(
        'Accesso negato: il tuo utente AD non appartiene al gruppo autorizzato.'
      );
    }

    const role: UserRole =
      ldap.adminGroupDN?.trim() && hasGroupMatch(memberOf, ldap.adminGroupDN) ? 'admin' : 'user';

    const sam = getFirstAttrString(entry.sAMAccountName);
    const upn = getFirstAttrString(entry.userPrincipalName);
    const mail = getFirstAttrString(entry.mail);
    const displayName =
      getFirstAttrString(entry.displayName) || getFirstAttrString(entry.cn) || sam || usernameInput;

    return {
      username: (sam || usernameInput.split('@')[0]).toLowerCase(),
      displayName,
      email: mail || (upn.includes('@') ? upn : ''),
      dn: userDN,
      role,
      groups: memberOf,
    };
  }

  // Mode B: Direct Bind with UPN or DOMAIN\username
  let principal = usernameInput;
  if (!usernameInput.includes('@') && !usernameInput.includes('\\') && ldap.defaultDomain?.trim()) {
    principal = `${usernameInput}@${ldap.defaultDomain.trim()}`;
  }

  const directClient = createLdapClient(ldap);
  try {
    await directClient.bind(principal, password);

    let displayName = usernameInput.split('@')[0].split('\\').pop() || usernameInput;
    let email = usernameInput.includes('@') ? usernameInput : '';
    let userDN = principal;
    let memberOf: string[] = [];

    if (baseDN) {
      try {
        const searchUsername = escapeLdapFilter(
          usernameInput.includes('\\') ? usernameInput.split('\\').pop() || usernameInput : usernameInput
        );
        const searchFilter = filterTemplate.includes('{{username}}')
          ? filterTemplate.replace(/\{\{username\}\}/g, searchUsername)
          : `(&(objectClass=user)(|(sAMAccountName=${searchUsername})(userPrincipalName=${searchUsername})))`;

        const res = await directClient.search(baseDN, {
          scope: 'sub',
          filter: searchFilter,
          attributes: ['dn', 'distinguishedName', 'sAMAccountName', 'displayName', 'cn', 'mail', 'memberOf'],
          sizeLimit: 2,
        });
        if (res.searchEntries && res.searchEntries.length > 0) {
          const entry = res.searchEntries[0] as Record<string, unknown>;
          userDN = getFirstAttrString(entry.dn || entry.distinguishedName) || userDN;
          displayName =
            getFirstAttrString(entry.displayName) || getFirstAttrString(entry.cn) || displayName;
          email = getFirstAttrString(entry.mail) || email;
          memberOf = normalizeAttrStrings(entry.memberOf);
        }
      } catch (searchErr) {
        console.warn('[LDAP Direct Bind] Ricerca attributi utente non riuscita:', searchErr);
      }
    }

    if (ldap.allowedGroupDN?.trim() && !hasGroupMatch(memberOf, ldap.allowedGroupDN)) {
      throw new Error(
        'Accesso negato: il tuo utente AD non appartiene al gruppo autorizzato.'
      );
    }

    const role: UserRole =
      ldap.adminGroupDN?.trim() && hasGroupMatch(memberOf, ldap.adminGroupDN) ? 'admin' : 'user';

    const cleanUsername = (
      usernameInput.includes('\\')
        ? usernameInput.split('\\').pop() || usernameInput
        : usernameInput.split('@')[0]
    ).toLowerCase();

    return {
      username: cleanUsername,
      displayName,
      email,
      dn: userDN,
      role,
      groups: memberOf,
    };
  } catch (err: unknown) {
    if (err instanceof Error && err.message.startsWith('Accesso negato:')) {
      throw err;
    }
    throw new Error('Credenziali Active Directory non valide o impossibile raggiungere il Domain Controller.');
  } finally {
    try {
      await directClient.unbind();
    } catch {
      // ignore
    }
  }
}
