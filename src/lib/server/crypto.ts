import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

let cachedSecret: Buffer | null = null;

export function getDataDir(): string {
  const dbPath = process.env.AI_ANONYMIZER_DB_PATH || path.join(process.cwd(), 'data', 'db.json');
  return path.dirname(dbPath);
}

/**
 * Returns a 32-byte encryption/signing key derived from APP_SECRET or a persisted random secret file.
 */
export function getAppSecret(): Buffer {
  if (process.env.APP_SECRET && process.env.APP_SECRET.trim().length > 0) {
    return crypto.createHash('sha256').update(process.env.APP_SECRET).digest();
  }

  if (cachedSecret) {
    return cachedSecret;
  }

  const dataDir = getDataDir();
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  }

  const secretPath = path.join(dataDir, '.secret');
  if (fs.existsSync(secretPath)) {
    const raw = fs.readFileSync(secretPath, 'utf8').trim();
    if (raw.length >= 32) {
      cachedSecret = crypto.createHash('sha256').update(raw).digest();
      return cachedSecret;
    }
  }

  const randomHex = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(secretPath, randomHex, { encoding: 'utf8', mode: 0o600 });
  cachedSecret = crypto.createHash('sha256').update(randomHex).digest();
  return cachedSecret;
}

/**
 * Resets cached in-memory secret (useful in automated tests with temp DB paths).
 */
export function resetSecretCacheForTests(): void {
  cachedSecret = null;
}

export function encryptSecret(plaintext: string): string {
  if (!plaintext) return '';
  const key = getAppSecret();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSecret(payload: string): string {
  if (!payload || !payload.startsWith('v1:')) return '';
  try {
    const parts = payload.split(':');
    if (parts.length !== 4) return '';
    const [, ivHex, tagHex, cipherHex] = parts;
    const iv = Buffer.from(ivHex, 'hex');
    const tag = Buffer.from(tagHex, 'hex');
    const encrypted = Buffer.from(cipherHex, 'hex');
    const key = getAppSecret();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return '';
  }
}

export function maskApiKey(plaintext: string): string {
  if (!plaintext) return '';
  if (plaintext.length <= 10) return '••••';
  return `${plaintext.slice(0, 7)}••••${plaintext.slice(-4)}`;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  if (!password || !stored || !stored.startsWith('scrypt:')) return false;
  const parts = stored.split(':');
  if (parts.length !== 3) return false;
  const [, salt, hashHex] = parts;
  try {
    const expected = Buffer.from(hashHex, 'hex');
    const derived = crypto.scryptSync(password, salt, 64);
    if (expected.length !== derived.length) return false;
    return crypto.timingSafeEqual(expected, derived);
  } catch {
    return false;
  }
}

export function signSessionToken(sessionId: string): string {
  const sig = crypto
    .createHmac('sha256', getAppSecret())
    .update(sessionId)
    .digest('hex');
  return `${sessionId}.${sig}`;
}

export function verifySessionToken(token: string): string | null {
  if (!token) return null;
  const dotIdx = token.lastIndexOf('.');
  if (dotIdx <= 0) return null;
  const sessionId = token.slice(0, dotIdx);
  const sigHex = token.slice(dotIdx + 1);
  if (!sessionId || !/^[0-9a-f]{64}$/i.test(sigHex)) return null;

  try {
    const expectedHex = crypto
      .createHmac('sha256', getAppSecret())
      .update(sessionId)
      .digest('hex');
    const a = Buffer.from(sigHex.toLowerCase(), 'hex');
    const b = Buffer.from(expectedHex, 'hex');
    if (a.length !== b.length) return null;
    if (!crypto.timingSafeEqual(a, b)) return null;
    return sessionId;
  } catch {
    return null;
  }
}
