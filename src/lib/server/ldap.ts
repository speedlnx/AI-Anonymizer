import net from 'node:net';
import tls from 'node:tls';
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

interface ParsedLdapUrl {
  url: string;
  isTls: boolean;
  host: string;
  port: number;
}

function parseAndValidateLdapUrl(rawUrl: string): ParsedLdapUrl {
  const url = (rawUrl || '').trim();
  if (!url || (!url.startsWith('ldap://') && !url.startsWith('ldaps://'))) {
    throw new Error('URL server LDAP non valido. Deve iniziare con ldap:// oppure ldaps://');
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('Formato URL server LDAP non valido.');
  }

  if (!parsed.hostname) {
    throw new Error('Hostname mancante nell’URL del server LDAP.');
  }

  const isTls = parsed.protocol === 'ldaps:';
  const port = parsed.port ? parseInt(parsed.port, 10) : isTls ? 636 : 389;

  if (!isTls && port === 636) {
    throw new Error(
      'Incongruenza protocollo/porta: stai usando "ldap://" sulla porta 636. Usa "ldaps://" per la porta 636 oppure la porta 389 per "ldap://".'
    );
  }
  if (isTls && port === 389) {
    throw new Error(
      'Incongruenza protocollo/porta: stai usando "ldaps://" sulla porta 389. Usa "ldap://" per la porta 389 oppure la porta 636 per "ldaps://".'
    );
  }

  return { url, isTls, host: parsed.hostname, port };
}

function probeLdapSocket(
  host: string,
  port: number,
  isTls: boolean,
  rejectUnauthorized: boolean
): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      if (err) reject(err);
      else resolve();
    };

    const socket = isTls
      ? tls.connect({ host, port, rejectUnauthorized, servername: net.isIP(host) ? undefined : host })
      : net.connect({ host, port });

    socket.setTimeout(8000);
    socket.once(isTls ? 'secureConnect' : 'connect', () => finish());
    socket.once('timeout', () => {
      const err = new Error(`Timeout di connessione TCP/TLS verso ${host}:${port}`) as Error & {
        code?: string;
      };
      err.code = 'ETIMEDOUT';
      finish(err);
    });
    socket.once('error', (err) => finish(err));
  });
}

function createLdapClient(ldap: LdapConfig): Client {
  const { url, isTls } = parseAndValidateLdapUrl(ldap.url);

  return new Client({
    url,
    timeout: 8000,
    connectTimeout: 8000,
    ...(isTls
      ? {
          tlsOptions: {
            rejectUnauthorized: ldap.tlsRejectUnauthorized !== false,
          },
        }
      : {}),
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

export interface LdapErrorDiagnosis {
  message: string;
  code?: string;
  hint?: string;
}

/**
 * Produces human-readable Italian diagnostic hints for common LDAP/AD connection,
 * TLS, DNS, and authentication errors.
 */
export function diagnoseLdapError(err: unknown, ldap: LdapConfig): LdapErrorDiagnosis {
  const errObj = err as { message?: string; code?: string; name?: string } | null;
  const rawMessage =
    err instanceof Error
      ? err.message
      : typeof errObj?.message === 'string'
      ? errObj.message
      : 'Errore sconosciuto di connessione LDAP';
  const code = typeof errObj?.code === 'string' ? errObj.code : undefined;
  const combined = `${code || ''} ${rawMessage}`.toLowerCase();

  const url = (ldap.url || '').trim().toLowerCase();
  const hasPort636 = /:636(\/|$)/.test(url);
  const hasPort389 = /:389(\/|$)/.test(url);

  // 1. Protocol vs port mismatch
  if (url.startsWith('ldap://') && hasPort636) {
    return {
      message: rawMessage,
      code,
      hint: 'Incongruenza protocollo/porta: stai usando "ldap://" (in chiaro) sulla porta 636 (riservata a LDAPS/TLS). Cambia l’URL in "ldaps://..." oppure usa la porta 389.',
    };
  }
  if (url.startsWith('ldaps://') && hasPort389) {
    return {
      message: rawMessage,
      code,
      hint: 'Incongruenza protocollo/porta: stai usando "ldaps://" (TLS) sulla porta 389 (LDAP in chiaro). Cambia l’URL in "ldap://..." oppure usa la porta 636.',
    };
  }

  // 2. TCP Reset (ECONNRESET)
  if (combined.includes('econnreset')) {
    const bindHint = !ldap.bindDN?.trim()
      ? ' Inoltre il campo "Bind DN" è vuoto: molti server AD/LDAP rifiutano le query anonime resettando il socket (prova a inserire un Bind DN di servizio oppure usa "Verifica Credenziali AD").'
      : '';
    return {
      message: rawMessage,
      code: code || 'ECONNRESET',
      hint: `Il server remoto (o un firewall/proxy) ha chiuso bruscamente la connessione (TCP RST). Verifica: (1) coerenza tra ldap:// (389) e ldaps:// (636); (2) che LDAPS su 636 abbia un certificato attivo sul Domain Controller; (3) eventuali policy AD di "LDAP Signing" obbligatorio su porta 389 o firewall/IDS intermedi.${bindHint}`,
    };
  }

  // 3. Connection Refused
  if (combined.includes('econnrefused')) {
    return {
      message: rawMessage,
      code: code || 'ECONNREFUSED',
      hint: 'Connessione rifiutata: nessun servizio LDAP/LDAPS in ascolto su host e porta indicati, oppure porta chiusa da firewall.',
    };
  }

  // 4. Timeout / Unreachable
  if (
    combined.includes('etimedout') ||
    combined.includes('enetunreach') ||
    combined.includes('ehostunreach') ||
    combined.includes('timeout')
  ) {
    return {
      message: rawMessage,
      code: code || 'ETIMEDOUT',
      hint: 'Timeout o rete non raggiungibile: verifica che il server/container abbia visibilità di rete verso il Domain Controller (VPN, routing, firewall sulla porta 389/636).',
    };
  }

  // 5. DNS Resolution
  if (combined.includes('enotfound') || combined.includes('eai_again')) {
    return {
      message: rawMessage,
      code: code || 'ENOTFOUND',
      hint: 'Risoluzione DNS fallita: impossibile trovare l’host specificato. Verifica il nome FQDN (es. dc01.azienda.local) o la configurazione DNS del server.',
    };
  }

  // 6. TLS / Certificate errors
  if (
    combined.includes('self_signed') ||
    combined.includes('unable_to_verify') ||
    combined.includes('cert_has_expired') ||
    combined.includes('altname') ||
    combined.includes('certificate') ||
    combined.includes('tls') ||
    combined.includes('ssl')
  ) {
    return {
      message: rawMessage,
      code,
      hint: 'Errore certificato TLS/LDAPS: se Active Directory usa un certificato interno/self-signed, disattiva l’opzione "Verifica certificato TLS" oppure verifica che l’hostname nell’URL corrisponda al Common Name / SAN del certificato.',
    };
  }

  // 7. Invalid credentials (LDAP 49)
  if (
    combined.includes('invalidcredentialserror') ||
    combined.includes('invalid credentials') ||
    combined.includes('data 52e') ||
    combined.includes('80090308')
  ) {
    return {
      message: rawMessage,
      code,
      hint: 'Credenziali rifiutate dal server LDAP (Error 49). Controlla il formato del Bind DN (es. CN=svc,OU=...,DC=... oppure utente@dominio.local) e la password.',
    };
  }

  // 8. Base DN / OperationsError
  if (
    combined.includes('nosuchobject') ||
    combined.includes('no such object') ||
    combined.includes('operations error')
  ) {
    return {
      message: rawMessage,
      code,
      hint: 'Base DN non valido oppure operazione non consentita senza bind autenticato. Verifica il Base DN (es. DC=azienda,DC=local) e il Bind DN di servizio.',
    };
  }

  return {
    message: rawMessage,
    code,
  };
}

export async function testLdapConnection(
  ldap: LdapConfig,
  overrideBindPassword?: string
): Promise<LdapConnectionTestResult> {
  const parsed = parseAndValidateLdapUrl(ldap.url);
  const client = createLdapClient(ldap);
  const bindPassword = resolveBindPassword(ldap, overrideBindPassword);

  try {
    if (!ldap.bindDN?.trim()) {
      // Try RootDSE query first; if the server rejects anonymous LDAP operations,
      // fall back to verifying raw TCP/TLS handshake reachability.
      try {
        await client.search('', {
          scope: 'base',
          filter: '(objectClass=*)',
          attributes: ['defaultNamingContext', 'dnsHostName'],
        });
        return {
          ok: true,
          message: 'Connessione al server LDAP riuscita (modalità Direct Bind senza Bind DN di servizio).',
        };
      } catch {
        await probeLdapSocket(
          parsed.host,
          parsed.port,
          parsed.isTls,
          ldap.tlsRejectUnauthorized !== false
        );
        return {
          ok: true,
          message: `Connessione ${parsed.isTls ? 'LDAPS (TLS)' : 'TCP'} verso ${parsed.host}:${parsed.port} riuscita (modalità Direct Bind).`,
          details:
            'Il server rifiuta le query anonime su RootDSE (comportamento normale su AD/LDAP protetti), ma la porta e il canale sono raggiungibili. Usa "Verifica Credenziali AD" per testare un login reale.',
        };
      }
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
    const diag = diagnoseLdapError(err, ldap);
    return {
      ok: false,
      message: `Connessione LDAP fallita: ${diag.message}`,
      details: diag.hint,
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
    const diag = diagnoseLdapError(err, ldap);
    const wrapped = new Error(
      'Credenziali Active Directory non valide o impossibile raggiungere il Domain Controller.'
    ) as Error & { diagnosticHint?: string; rawMessage?: string };
    wrapped.diagnosticHint = diag.hint;
    wrapped.rawMessage = diag.message;
    throw wrapped;
  } finally {
    try {
      await directClient.unbind();
    } catch {
      // ignore
    }
  }
}
