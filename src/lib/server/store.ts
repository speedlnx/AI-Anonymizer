import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { CustomRule, EntityType } from '../anonymizer/types';
import { isValidEntityType } from '../anonymizer/categories';
import {
  decryptSecret,
  encryptSecret,
  hashPassword,
  maskApiKey,
} from './crypto';

export type UserRole = 'admin' | 'user';
export type AuthSource = 'local' | 'ldap';
export type AiProviderId = 'openai' | 'anthropic' | 'mock';

export interface UserRecord {
  id: string;
  username: string;
  displayName: string;
  email: string;
  role: UserRole;
  authSource: AuthSource;
  passwordHash?: string;
  mustChangePassword?: boolean;
  active: boolean;
  historyEnabled: boolean;
  apiKeys: {
    openai?: string;
    anthropic?: string;
  };
  preferredProvider?: AiProviderId;
  preferredModel?: string;
  excludedCategories?: EntityType[];
  customRules?: CustomRule[];
  createdAt: number;
  lastLoginAt?: number;
}

export interface PublicUser {
  id: string;
  username: string;
  displayName: string;
  email: string;
  role: UserRole;
  authSource: AuthSource;
  mustChangePassword: boolean;
  active: boolean;
  historyEnabled: boolean;
  hasPersonalOpenai: boolean;
  personalOpenaiPreview: string;
  hasPersonalAnthropic: boolean;
  personalAnthropicPreview: string;
  preferredProvider?: AiProviderId;
  preferredModel?: string;
  excludedCategories: EntityType[];
  customRules: CustomRule[];
  createdAt: number;
  lastLoginAt?: number;
}

export interface LdapConfig {
  enabled: boolean;
  url: string;
  baseDN: string;
  bindDN: string;
  bindPasswordEnc?: string;
  userSearchFilter: string;
  adminGroupDN: string;
  allowedGroupDN: string;
  defaultDomain: string;
  tlsRejectUnauthorized: boolean;
  autoCreateUsers: boolean;
}

export interface GlobalSettings {
  excludedCategories: EntityType[];
  globalApiKeys: {
    openai?: string;
    anthropic?: string;
  };
  allowUserApiKeys: boolean;
  allowUserHistory: boolean;
  ldap: LdapConfig;
}

export interface PublicSettings {
  excludedCategories: EntityType[];
  hasGlobalOpenai: boolean;
  globalOpenaiPreview: string;
  hasGlobalAnthropic: boolean;
  globalAnthropicPreview: string;
  allowUserApiKeys: boolean;
  allowUserHistory: boolean;
  ldapEnabled: boolean;
}

export interface AdminSettingsView extends PublicSettings {
  ldap: Omit<LdapConfig, 'bindPasswordEnc'> & {
    hasBindPassword: boolean;
  };
}

export interface SessionRecord {
  id: string;
  userId: string;
  createdAt: number;
  expiresAt: number;
}

export interface ConversationRecord {
  id: string;
  userId: string;
  title: string;
  provider: AiProviderId;
  model: string;
  originalPromptEnc: string;
  anonymizedPrompt: string;
  rawAiResponse: string;
  restoredAiResponseEnc: string;
  mappingsCount: number;
  tokensUsed: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    cachedTokens?: number;
  };
  createdAt: number;
}

export interface PublicConversation {
  id: string;
  title: string;
  provider: AiProviderId;
  model: string;
  originalPrompt: string;
  anonymizedPrompt: string;
  rawAiResponse: string;
  restoredAiResponse: string;
  mappingsCount: number;
  tokensUsed: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    cachedTokens?: number;
  };
  createdAt: number;
}

interface DatabaseSchema {
  version: number;
  users: UserRecord[];
  sessions: SessionRecord[];
  settings: GlobalSettings;
  conversations: ConversationRecord[];
}

export const DEFAULT_LDAP_FILTER =
  '(&(objectClass=user)(objectCategory=person)(|(sAMAccountName={{username}})(userPrincipalName={{username}})(mail={{username}})))';

function createDefaultSettings(): GlobalSettings {
  return {
    excludedCategories: [],
    globalApiKeys: {},
    allowUserApiKeys: true,
    allowUserHistory: true,
    ldap: {
      enabled: false,
      url: '',
      baseDN: '',
      bindDN: '',
      bindPasswordEnc: '',
      userSearchFilter: DEFAULT_LDAP_FILTER,
      adminGroupDN: '',
      allowedGroupDN: '',
      defaultDomain: '',
      tlsRejectUnauthorized: true,
      autoCreateUsers: true,
    },
  };
}

export function getDbPath(): string {
  return process.env.AI_ANONYMIZER_DB_PATH || path.join(process.cwd(), 'data', 'db.json');
}

let writeQueue: Promise<unknown> = Promise.resolve();
let bootstrapLogged = false;

function withWriteLock<T>(fn: () => T | Promise<T>): Promise<T> {
  const run = writeQueue.then(fn, fn);
  writeQueue = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

function createInitialDb(): DatabaseSchema {
  const initialUsername = (process.env.INITIAL_ADMIN_USERNAME || 'admin').trim().toLowerCase();
  const initialPassword = process.env.INITIAL_ADMIN_PASSWORD || 'Admin123!';

  const adminUser: UserRecord = {
    id: `usr_${crypto.randomUUID()}`,
    username: initialUsername,
    displayName: 'Amministratore',
    email: '',
    role: 'admin',
    authSource: 'local',
    passwordHash: hashPassword(initialPassword),
    mustChangePassword: !process.env.INITIAL_ADMIN_PASSWORD,
    active: true,
    historyEnabled: false,
    apiKeys: {},
    excludedCategories: [],
    customRules: [],
    createdAt: Date.now(),
  };

  if (!bootstrapLogged) {
    bootstrapLogged = true;
    console.info(
      `[AI-Anonymizer] Database inizializzato. Utente amministratore iniziale: "${initialUsername}". Cambia la password al primo accesso.`
    );
  }

  return {
    version: 1,
    users: [adminUser],
    sessions: [],
    settings: createDefaultSettings(),
    conversations: [],
  };
}

function writeDbSync(db: DatabaseSchema): void {
  const dbPath = getDbPath();
  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
  const tmpPath = `${dbPath}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpPath, dbPath);
}

function sanitizeCustomRules(raw: unknown): CustomRule[] {
  if (!Array.isArray(raw)) return [];
  const out: CustomRule[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const text = typeof r.text === 'string' ? r.text.trim() : '';
    if (!text) continue;
    const id =
      typeof r.id === 'string' && r.id.trim()
        ? r.id.trim()
        : `custom_${crypto.randomUUID()}`;
    const isRegex = Boolean(r.isRegex);
    const caseSensitive = Boolean(r.caseSensitive);
    const categoryLabel =
      typeof r.categoryLabel === 'string' && r.categoryLabel.trim()
        ? r.categoryLabel.trim()
        : 'Personalizzato';

    const dup = out.some((existing) => {
      if (existing.isRegex !== isRegex) return false;
      if (caseSensitive || existing.caseSensitive) return existing.text === text;
      return existing.text.toLowerCase() === text.toLowerCase();
    });
    if (!dup) {
      out.push({ id, text, isRegex, caseSensitive, categoryLabel });
    }
  }
  return out;
}

function readDbSync(): DatabaseSchema {
  const dbPath = getDbPath();
  if (!fs.existsSync(/*turbopackIgnore: true*/ dbPath)) {
    const initial = createInitialDb();
    writeDbSync(initial);
    return initial;
  }

  try {
    const raw = fs.readFileSync(/*turbopackIgnore: true*/ dbPath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
    const defaults = createDefaultSettings();

    const rawUsers = Array.isArray(parsed.users) ? parsed.users : [];
    const db: DatabaseSchema = {
      version: typeof parsed.version === 'number' ? parsed.version : 1,
      users: rawUsers.map((u) => ({
        ...u,
        excludedCategories: Array.isArray(u.excludedCategories)
          ? Array.from(new Set(u.excludedCategories)).filter((t) => isValidEntityType(t))
          : [],
        customRules: sanitizeCustomRules(u.customRules),
      })),
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
      settings: {
        excludedCategories: Array.isArray(parsed.settings?.excludedCategories)
          ? parsed.settings!.excludedCategories.filter((t) => isValidEntityType(t))
          : defaults.excludedCategories,
        globalApiKeys: parsed.settings?.globalApiKeys || {},
        allowUserApiKeys:
          typeof parsed.settings?.allowUserApiKeys === 'boolean'
            ? parsed.settings.allowUserApiKeys
            : true,
        allowUserHistory:
          typeof parsed.settings?.allowUserHistory === 'boolean'
            ? parsed.settings.allowUserHistory
            : true,
        ldap: {
          ...defaults.ldap,
          ...(parsed.settings?.ldap || {}),
        },
      },
      conversations: Array.isArray(parsed.conversations) ? parsed.conversations : [],
    };

    if (db.users.length === 0) {
      const seeded = createInitialDb();
      db.users = seeded.users;
      writeDbSync(db);
    }

    return db;
  } catch (err) {
    console.error('[AI-Anonymizer] Errore lettura db.json:', err);
    throw new Error('Impossibile leggere il database locale dell’applicazione.');
  }
}

export function toPublicUser(user: UserRecord): PublicUser {
  const openaiDec = user.apiKeys?.openai ? decryptSecret(user.apiKeys.openai) : '';
  const anthropicDec = user.apiKeys?.anthropic ? decryptSecret(user.apiKeys.anthropic) : '';

  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    email: user.email,
    role: user.role,
    authSource: user.authSource,
    mustChangePassword: Boolean(user.mustChangePassword),
    active: user.active,
    historyEnabled: Boolean(user.historyEnabled),
    hasPersonalOpenai: Boolean(openaiDec),
    personalOpenaiPreview: maskApiKey(openaiDec),
    hasPersonalAnthropic: Boolean(anthropicDec),
    personalAnthropicPreview: maskApiKey(anthropicDec),
    preferredProvider: user.preferredProvider,
    preferredModel: user.preferredModel,
    excludedCategories: Array.isArray(user.excludedCategories) ? user.excludedCategories : [],
    customRules: Array.isArray(user.customRules) ? user.customRules : [],
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
  };
}

export function toPublicSettings(settings: GlobalSettings): PublicSettings {
  const globalOpenaiDec = settings.globalApiKeys?.openai
    ? decryptSecret(settings.globalApiKeys.openai)
    : '';
  const globalAnthropicDec = settings.globalApiKeys?.anthropic
    ? decryptSecret(settings.globalApiKeys.anthropic)
    : '';

  return {
    excludedCategories: settings.excludedCategories || [],
    hasGlobalOpenai: Boolean(globalOpenaiDec),
    globalOpenaiPreview: maskApiKey(globalOpenaiDec),
    hasGlobalAnthropic: Boolean(globalAnthropicDec),
    globalAnthropicPreview: maskApiKey(globalAnthropicDec),
    allowUserApiKeys: settings.allowUserApiKeys,
    allowUserHistory: settings.allowUserHistory,
    ldapEnabled: Boolean(settings.ldap?.enabled),
  };
}

export function toAdminSettingsView(settings: GlobalSettings): AdminSettingsView {
  const pub = toPublicSettings(settings);
  const { bindPasswordEnc, ...restLdap } = settings.ldap;
  return {
    ...pub,
    ldap: {
      ...restLdap,
      hasBindPassword: Boolean(bindPasswordEnc && decryptSecret(bindPasswordEnc)),
    },
  };
}

export function toPublicConversation(c: ConversationRecord): PublicConversation {
  return {
    id: c.id,
    title: c.title,
    provider: c.provider,
    model: c.model,
    originalPrompt: decryptSecret(c.originalPromptEnc),
    anonymizedPrompt: c.anonymizedPrompt,
    rawAiResponse: c.rawAiResponse,
    restoredAiResponse: decryptSecret(c.restoredAiResponseEnc),
    mappingsCount: c.mappingsCount,
    tokensUsed: c.tokensUsed,
    createdAt: c.createdAt,
  };
}

// --- SETTINGS ---

export function getGlobalSettingsRaw(): GlobalSettings {
  return readDbSync().settings;
}

export function getPublicSettings(): PublicSettings {
  return toPublicSettings(readDbSync().settings);
}

export function getAdminSettingsView(): AdminSettingsView {
  return toAdminSettingsView(readDbSync().settings);
}

export interface UpdateSettingsInput {
  excludedCategories?: EntityType[];
  allowUserApiKeys?: boolean;
  allowUserHistory?: boolean;
  globalApiKeys?: {
    openai?: string | null;
    anthropic?: string | null;
  };
  ldap?: Partial<Omit<LdapConfig, 'bindPasswordEnc'>> & {
    bindPassword?: string | null;
    clearBindPassword?: boolean;
  };
}

export async function updateGlobalSettings(input: UpdateSettingsInput): Promise<AdminSettingsView> {
  return withWriteLock(() => {
    const db = readDbSync();
    const current = db.settings;

    if (Array.isArray(input.excludedCategories)) {
      const unique = Array.from(new Set(input.excludedCategories)).filter((t) =>
        isValidEntityType(t)
      );
      current.excludedCategories = unique;
    }

    if (typeof input.allowUserApiKeys === 'boolean') {
      current.allowUserApiKeys = input.allowUserApiKeys;
    }

    if (typeof input.allowUserHistory === 'boolean') {
      current.allowUserHistory = input.allowUserHistory;
    }

    if (input.globalApiKeys) {
      if (input.globalApiKeys.openai !== undefined) {
        const val = (input.globalApiKeys.openai || '').trim();
        current.globalApiKeys.openai = val ? encryptSecret(val) : undefined;
      }
      if (input.globalApiKeys.anthropic !== undefined) {
        const val = (input.globalApiKeys.anthropic || '').trim();
        current.globalApiKeys.anthropic = val ? encryptSecret(val) : undefined;
      }
    }

    if (input.ldap) {
      const { bindPassword, clearBindPassword, ...ldapFields } = input.ldap;
      current.ldap = {
        ...current.ldap,
        ...ldapFields,
      };
      if (clearBindPassword || bindPassword === null) {
        current.ldap.bindPasswordEnc = '';
      } else if (typeof bindPassword === 'string' && bindPassword.trim().length > 0) {
        current.ldap.bindPasswordEnc = encryptSecret(bindPassword.trim());
      }
    }

    writeDbSync(db);
    return toAdminSettingsView(current);
  });
}

// --- USERS ---

export function listUsers(): PublicUser[] {
  const db = readDbSync();
  return db.users.map(toPublicUser).sort((a, b) => a.createdAt - b.createdAt);
}

export function getUserById(id: string): UserRecord | null {
  const db = readDbSync();
  return db.users.find((u) => u.id === id) || null;
}

export function getUserByUsername(username: string): UserRecord | null {
  const normalized = username.trim().toLowerCase();
  const db = readDbSync();
  return db.users.find((u) => u.username.toLowerCase() === normalized) || null;
}

export interface CreateUserInput {
  username: string;
  displayName?: string;
  email?: string;
  role?: UserRole;
  authSource?: AuthSource;
  password?: string;
  active?: boolean;
  historyEnabled?: boolean;
  mustChangePassword?: boolean;
}

export async function createUser(input: CreateUserInput): Promise<PublicUser> {
  return withWriteLock(() => {
    const db = readDbSync();
    const normalized = input.username.trim().toLowerCase();
    if (!normalized) {
      throw new Error('Username non valido.');
    }
    if (db.users.some((u) => u.username.toLowerCase() === normalized)) {
      throw new Error(`L'utente "${normalized}" esiste già.`);
    }

    const authSource: AuthSource = input.authSource || 'local';
    if (authSource === 'local' && (!input.password || input.password.length < 6)) {
      throw new Error('La password per un utente locale deve avere almeno 6 caratteri.');
    }

    const newUser: UserRecord = {
      id: `usr_${crypto.randomUUID()}`,
      username: normalized,
      displayName: (input.displayName || input.username).trim(),
      email: (input.email || '').trim(),
      role: input.role === 'admin' ? 'admin' : 'user',
      authSource,
      passwordHash: authSource === 'local' && input.password ? hashPassword(input.password) : undefined,
      mustChangePassword: authSource === 'local' ? Boolean(input.mustChangePassword) : false,
      active: input.active !== undefined ? Boolean(input.active) : true,
      historyEnabled: Boolean(input.historyEnabled),
      apiKeys: {},
      excludedCategories: [],
      customRules: [],
      createdAt: Date.now(),
    };

    db.users.push(newUser);
    writeDbSync(db);
    return toPublicUser(newUser);
  });
}

export interface UpdateUserInput {
  displayName?: string;
  email?: string;
  role?: UserRole;
  active?: boolean;
  historyEnabled?: boolean;
  password?: string;
  mustChangePassword?: boolean;
  preferredProvider?: AiProviderId;
  preferredModel?: string;
  excludedCategories?: EntityType[];
  customRules?: CustomRule[];
  lastLoginAt?: number;
}

export async function updateUser(userId: string, input: UpdateUserInput): Promise<UserRecord> {
  return withWriteLock(() => {
    const db = readDbSync();
    const idx = db.users.findIndex((u) => u.id === userId);
    if (idx === -1) {
      throw new Error('Utente non trovato.');
    }

    const target = db.users[idx];
    const nextRole = input.role !== undefined ? input.role : target.role;
    const nextActive = input.active !== undefined ? input.active : target.active;

    // Ensure at least one active admin remains
    if (target.role === 'admin' && target.active && (nextRole !== 'admin' || !nextActive)) {
      const otherActiveAdmins = db.users.filter(
        (u) => u.id !== userId && u.role === 'admin' && u.active
      );
      if (otherActiveAdmins.length === 0) {
        throw new Error('Deve rimanere almeno un amministratore attivo nel sistema.');
      }
    }

    if (input.displayName !== undefined) target.displayName = input.displayName.trim() || target.username;
    if (input.email !== undefined) target.email = input.email.trim();
    if (input.role !== undefined) target.role = input.role;
    if (input.active !== undefined) target.active = input.active;
    if (input.historyEnabled !== undefined) target.historyEnabled = input.historyEnabled;
    if (input.mustChangePassword !== undefined) target.mustChangePassword = input.mustChangePassword;
    if (input.preferredProvider !== undefined) target.preferredProvider = input.preferredProvider;
    if (input.preferredModel !== undefined) target.preferredModel = input.preferredModel;
    if (input.excludedCategories !== undefined) {
      target.excludedCategories = Array.from(new Set(input.excludedCategories)).filter((t) =>
        isValidEntityType(t)
      );
    }
    if (input.customRules !== undefined) {
      target.customRules = sanitizeCustomRules(input.customRules);
    }
    if (input.lastLoginAt !== undefined) target.lastLoginAt = input.lastLoginAt;

    if (input.password !== undefined && input.password.length > 0) {
      if (target.authSource !== 'local') {
        throw new Error('Impossibile impostare una password locale per un utente LDAP/AD.');
      }
      if (input.password.length < 6) {
        throw new Error('La password deve contenere almeno 6 caratteri.');
      }
      target.passwordHash = hashPassword(input.password);
    }

    // Revoke active sessions if deactivated
    if (!target.active) {
      db.sessions = db.sessions.filter((s) => s.userId !== userId);
    }

    db.users[idx] = target;
    writeDbSync(db);
    return target;
  });
}

export async function updateUserApiKeys(
  userId: string,
  keys: { openai?: string | null; anthropic?: string | null }
): Promise<UserRecord> {
  return withWriteLock(() => {
    const db = readDbSync();
    const idx = db.users.findIndex((u) => u.id === userId);
    if (idx === -1) {
      throw new Error('Utente non trovato.');
    }
    const target = db.users[idx];
    target.apiKeys = target.apiKeys || {};

    if (keys.openai !== undefined) {
      const val = (keys.openai || '').trim();
      target.apiKeys.openai = val ? encryptSecret(val) : undefined;
    }
    if (keys.anthropic !== undefined) {
      const val = (keys.anthropic || '').trim();
      target.apiKeys.anthropic = val ? encryptSecret(val) : undefined;
    }

    db.users[idx] = target;
    writeDbSync(db);
    return target;
  });
}

export async function deleteUser(userId: string): Promise<void> {
  return withWriteLock(() => {
    const db = readDbSync();
    const target = db.users.find((u) => u.id === userId);
    if (!target) {
      throw new Error('Utente non trovato.');
    }
    if (target.role === 'admin' && target.active) {
      const otherActiveAdmins = db.users.filter(
        (u) => u.id !== userId && u.role === 'admin' && u.active
      );
      if (otherActiveAdmins.length === 0) {
        throw new Error('Impossibile eliminare l’unico amministratore attivo.');
      }
    }

    db.users = db.users.filter((u) => u.id !== userId);
    db.sessions = db.sessions.filter((s) => s.userId !== userId);
    db.conversations = db.conversations.filter((c) => c.userId !== userId);
    writeDbSync(db);
  });
}

export async function upsertLdapUser(profile: {
  username: string;
  displayName: string;
  email: string;
  role: UserRole;
  autoCreate: boolean;
}): Promise<UserRecord> {
  return withWriteLock(() => {
    const db = readDbSync();
    const normalized = profile.username.trim().toLowerCase();
    const existingIdx = db.users.findIndex((u) => u.username.toLowerCase() === normalized);

    if (existingIdx !== -1) {
      const existing = db.users[existingIdx];
      if (!existing.active) {
        throw new Error('Account disabilitato dall’amministratore.');
      }
      if (existing.authSource !== 'ldap') {
        throw new Error(
          `Esiste già un account locale con username "${normalized}". Usa l’autenticazione locale.`
        );
      }
      existing.displayName = profile.displayName || existing.displayName;
      existing.email = profile.email || existing.email;
      // Sync role from AD group if admin group is configured or keep existing
      existing.role = profile.role;
      existing.lastLoginAt = Date.now();
      db.users[existingIdx] = existing;
      writeDbSync(db);
      return existing;
    }

    if (!profile.autoCreate) {
      throw new Error(
        'Utente Active Directory valido, ma il provisioning automatico è disabilitato. Chiedi all’amministratore di abilitare il tuo account.'
      );
    }

    const created: UserRecord = {
      id: `usr_${crypto.randomUUID()}`,
      username: normalized,
      displayName: profile.displayName || normalized,
      email: profile.email || '',
      role: profile.role,
      authSource: 'ldap',
      mustChangePassword: false,
      active: true,
      historyEnabled: false,
      apiKeys: {},
      excludedCategories: [],
      customRules: [],
      createdAt: Date.now(),
      lastLoginAt: Date.now(),
    };

    db.users.push(created);
    writeDbSync(db);
    return created;
  });
}

// --- SESSIONS ---

export async function createSession(userId: string, ttlMs: number): Promise<SessionRecord> {
  return withWriteLock(() => {
    const db = readDbSync();
    const now = Date.now();
    // Prune expired sessions opportunistically
    db.sessions = db.sessions.filter((s) => s.expiresAt > now);

    const session: SessionRecord = {
      id: `ses_${crypto.randomUUID()}`,
      userId,
      createdAt: now,
      expiresAt: now + ttlMs,
    };
    db.sessions.push(session);
    writeDbSync(db);
    return session;
  });
}

export function getSessionAndUser(
  sessionId: string
): { session: SessionRecord; user: UserRecord } | null {
  const db = readDbSync();
  const now = Date.now();
  const session = db.sessions.find((s) => s.id === sessionId && s.expiresAt > now);
  if (!session) return null;
  const user = db.users.find((u) => u.id === session.userId && u.active);
  if (!user) return null;
  return { session, user };
}

export async function deleteSession(sessionId: string): Promise<void> {
  return withWriteLock(() => {
    const db = readDbSync();
    const before = db.sessions.length;
    db.sessions = db.sessions.filter((s) => s.id !== sessionId);
    if (db.sessions.length !== before) {
      writeDbSync(db);
    }
  });
}

// --- CONVERSATIONS HISTORY ---

export function listUserConversations(userId: string): PublicConversation[] {
  const db = readDbSync();
  return db.conversations
    .filter((c) => c.userId === userId)
    .sort((a, b) => b.createdAt - a.createdAt)
    .map(toPublicConversation);
}

export async function addConversation(input: {
  userId: string;
  title?: string;
  provider: AiProviderId;
  model: string;
  originalPrompt: string;
  anonymizedPrompt: string;
  rawAiResponse: string;
  restoredAiResponse: string;
  mappingsCount: number;
  tokensUsed: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    cachedTokens?: number;
  };
}): Promise<PublicConversation> {
  return withWriteLock(() => {
    const db = readDbSync();
    const rawPreview = input.anonymizedPrompt.replace(/\s+/g, ' ').trim();
    const autoTitle =
      rawPreview.length > 70 ? `${rawPreview.slice(0, 70)}...` : rawPreview || 'Conversazione AI';

    const record: ConversationRecord = {
      id: `conv_${crypto.randomUUID()}`,
      userId: input.userId,
      title: (input.title || autoTitle).trim(),
      provider: input.provider,
      model: input.model,
      originalPromptEnc: encryptSecret(input.originalPrompt),
      anonymizedPrompt: input.anonymizedPrompt,
      rawAiResponse: input.rawAiResponse,
      restoredAiResponseEnc: encryptSecret(input.restoredAiResponse),
      mappingsCount: input.mappingsCount,
      tokensUsed: input.tokensUsed,
      createdAt: Date.now(),
    };

    db.conversations.push(record);

    // Keep at most 500 conversations per user to prevent unbounded file growth
    const userConvs = db.conversations
      .filter((c) => c.userId === input.userId)
      .sort((a, b) => b.createdAt - a.createdAt);
    if (userConvs.length > 500) {
      const keepIds = new Set(userConvs.slice(0, 500).map((c) => c.id));
      db.conversations = db.conversations.filter(
        (c) => c.userId !== input.userId || keepIds.has(c.id)
      );
    }

    writeDbSync(db);
    return toPublicConversation(record);
  });
}

export async function deleteConversation(userId: string, convId: string): Promise<boolean> {
  return withWriteLock(() => {
    const db = readDbSync();
    const exists = db.conversations.some((c) => c.id === convId && c.userId === userId);
    if (!exists) return false;
    db.conversations = db.conversations.filter((c) => !(c.id === convId && c.userId === userId));
    writeDbSync(db);
    return true;
  });
}

export async function clearUserConversations(userId: string): Promise<number> {
  return withWriteLock(() => {
    const db = readDbSync();
    const count = db.conversations.filter((c) => c.userId === userId).length;
    if (count > 0) {
      db.conversations = db.conversations.filter((c) => c.userId !== userId);
      writeDbSync(db);
    }
    return count;
  });
}

// --- API KEY RESOLUTION FOR /api/ai-chat ---

export type ApiKeySourcePref = 'auto' | 'account' | 'global' | 'manual';

export function resolveEffectiveApiKey(
  user: UserRecord,
  provider: 'openai' | 'anthropic',
  sourcePref: ApiKeySourcePref = 'auto',
  manualKey?: string
): { apiKey: string; sourceUsed: 'account' | 'global' | 'manual' | 'none' } {
  const settings = getGlobalSettingsRaw();
  const canUsePersonal = settings.allowUserApiKeys || user.role === 'admin';
  const personalKey =
    canUsePersonal && user.apiKeys?.[provider] ? decryptSecret(user.apiKeys[provider]!) : '';
  const globalKey = settings.globalApiKeys?.[provider]
    ? decryptSecret(settings.globalApiKeys[provider]!)
    : '';
  const trimmedManual = (manualKey || '').trim();

  if (sourcePref === 'account') {
    return personalKey
      ? { apiKey: personalKey, sourceUsed: 'account' }
      : { apiKey: '', sourceUsed: 'none' };
  }
  if (sourcePref === 'global') {
    return globalKey
      ? { apiKey: globalKey, sourceUsed: 'global' }
      : { apiKey: '', sourceUsed: 'none' };
  }
  if (sourcePref === 'manual') {
    return trimmedManual
      ? { apiKey: trimmedManual, sourceUsed: 'manual' }
      : { apiKey: '', sourceUsed: 'none' };
  }

  // 'auto': Personal > Global > Manual
  if (personalKey) return { apiKey: personalKey, sourceUsed: 'account' };
  if (globalKey) return { apiKey: globalKey, sourceUsed: 'global' };
  if (trimmedManual) return { apiKey: trimmedManual, sourceUsed: 'manual' };
  return { apiKey: '', sourceUsed: 'none' };
}
