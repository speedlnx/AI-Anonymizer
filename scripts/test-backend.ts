import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-anonymizer-backend-test-'));
process.env.AI_ANONYMIZER_DB_PATH = path.join(tempDir, 'db.json');

import {
  decryptSecret,
  encryptSecret,
  hashPassword,
  maskApiKey,
  resetSecretCacheForTests,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from '../src/lib/server/crypto';
import {
  addConversation,
  clearUserConversations,
  createSession,
  createUser,
  deleteConversation,
  deleteUser,
  getAdminSettingsView,
  getPublicSettings,
  getSessionAndUser,
  getUserByUsername,
  listUserConversations,
  listUsers,
  resolveEffectiveApiKey,
  updateGlobalSettings,
  updateUser,
  updateUserApiKeys,
  upsertLdapUser,
} from '../src/lib/server/store';
import { escapeLdapFilter } from '../src/lib/server/ldap';

function assert(cond: boolean, msg: string) {
  if (!cond) {
    throw new Error(`BACKEND TEST FAILED: ${msg}`);
  }
  console.log(`✓ PASS: ${msg}`);
}

async function run() {
  try {
    resetSecretCacheForTests();

    console.log('--- BACKEND TEST 1: CRYPTO & PASSWORD HASHING ---');
    const encrypted = encryptSecret('sk-proj-supersecret-123456');
    assert(encrypted.startsWith('v1:'), 'AES-256-GCM payload prefix');
    assert(!encrypted.includes('supersecret'), 'Plaintext not leaked in ciphertext');
    assert(decryptSecret(encrypted) === 'sk-proj-supersecret-123456', 'AES-256-GCM roundtrip');
    assert(maskApiKey('sk-proj-supersecret-123456') === 'sk-proj••••3456', 'API key masking');

    const pwdHash = hashPassword('MyPass123!');
    assert(verifyPassword('MyPass123!', pwdHash), 'Password scrypt verification succeeds');
    assert(!verifyPassword('WrongPass', pwdHash), 'Wrong password rejected');

    const signed = signSessionToken('ses_abc');
    assert(verifySessionToken(signed) === 'ses_abc', 'HMAC session token valid');
    assert(verifySessionToken(`${signed}tamper`) === null, 'Tampered session token rejected');

    console.log('\n--- BACKEND TEST 2: DEFAULT ADMIN BOOTSTRAP & USER MANAGEMENT ---');
    const users = listUsers();
    assert(users.length === 1 && users[0].username === 'admin' && users[0].role === 'admin', 'Default admin seeded');
    const adminRec = getUserByUsername('admin');
    assert(Boolean(adminRec && adminRec.passwordHash && verifyPassword('Admin123!', adminRec.passwordHash)), 'Default admin password verified');

    const user1 = await createUser({
      username: 'mario.rossi',
      displayName: 'Mario Rossi',
      email: 'mario.rossi@test.it',
      role: 'user',
      authSource: 'local',
      password: 'Password123!',
    });
    assert(user1.username === 'mario.rossi' && user1.role === 'user', 'Local user created');

    let lastAdminBlocked = false;
    try {
      await updateUser(adminRec!.id, { role: 'user' });
    } catch {
      lastAdminBlocked = true;
    }
    assert(lastAdminBlocked, 'Last active admin cannot be demoted');

    console.log('\n--- BACKEND TEST 3: PER-USER EXCLUSIONS, CUSTOM RULES & API KEYS ---');
    await updateGlobalSettings({
      globalApiKeys: { openai: 'sk-global-openai-key-9999' },
      allowUserApiKeys: true,
      allowUserHistory: true,
    });
    const pubSettings = getPublicSettings();
    assert(pubSettings.hasGlobalOpenai && pubSettings.globalOpenaiPreview.endsWith('9999'), 'Global OpenAI key masked in public settings');

    await updateUser(user1.id, {
      excludedCategories: ['PHONE', 'CREDIT_CARD'],
      customRules: [
        { id: 'r1', text: 'Acme Srl', isRegex: false, caseSensitive: false, categoryLabel: 'Azienda' },
      ],
    });
    const user1Prefs = getUserByUsername('mario.rossi')!;
    const adminPrefs = getUserByUsername('admin')!;
    assert(
      Boolean(
        user1Prefs.excludedCategories?.includes('PHONE') &&
          user1Prefs.excludedCategories?.includes('CREDIT_CARD')
      ),
      'Per-user excluded categories persisted for user1'
    );
    assert((adminPrefs.excludedCategories || []).length === 0, 'Other user does not inherit user1 exclusions');
    assert(
      user1Prefs.customRules?.length === 1 && user1Prefs.customRules[0].text === 'Acme Srl',
      'Per-user custom rules persisted for user1'
    );
    assert((adminPrefs.customRules || []).length === 0, 'Other user does not inherit user1 custom rules');

    const user1Full = getUserByUsername('mario.rossi')!;
    const resolvedGlobal = resolveEffectiveApiKey(user1Full, 'openai', 'auto');
    assert(resolvedGlobal.apiKey === 'sk-global-openai-key-9999' && resolvedGlobal.sourceUsed === 'global', 'Falls back to global API key');

    await updateUserApiKeys(user1.id, { openai: 'sk-personal-openai-1111' });
    const user1Updated = getUserByUsername('mario.rossi')!;
    const resolvedPersonal = resolveEffectiveApiKey(user1Updated, 'openai', 'auto');
    assert(resolvedPersonal.apiKey === 'sk-personal-openai-1111' && resolvedPersonal.sourceUsed === 'account', 'Personal API key takes priority in auto mode');
    const resolvedForcedGlobal = resolveEffectiveApiKey(user1Updated, 'openai', 'global');
    assert(resolvedForcedGlobal.apiKey === 'sk-global-openai-key-9999' && resolvedForcedGlobal.sourceUsed === 'global', 'Explicit global key override works');

    console.log('\n--- BACKEND TEST 4: CONVERSATION HISTORY ISOLATION & ENCRYPTION ---');
    await addConversation({
      userId: user1.id,
      provider: 'openai',
      model: 'gpt-4o',
      originalPrompt: 'Test segreto RSSMRA85M01H501Z',
      anonymizedPrompt: 'Test segreto [CODICE_FISCALE_1]',
      rawAiResponse: 'Ricevuto [CODICE_FISCALE_1]',
      restoredAiResponse: 'Ricevuto RSSMRA85M01H501Z',
      mappingsCount: 1,
      tokensUsed: { promptTokens: 10, completionTokens: 5, totalTokens: 15 },
    });

    const user1Convs = listUserConversations(user1.id);
    const adminConvs = listUserConversations(adminRec!.id);
    assert(user1Convs.length === 1 && user1Convs[0].originalPrompt.includes('RSSMRA85M01H501Z'), 'User1 sees own decrypted conversation');
    assert(adminConvs.length === 0, 'Other user does not see user1 conversations');

    const rawDb = fs.readFileSync(process.env.AI_ANONYMIZER_DB_PATH!, 'utf8');
    assert(!rawDb.includes('Test segreto RSSMRA85M01H501Z'), 'Original prompt encrypted at rest in db.json');

    await deleteConversation(user1.id, user1Convs[0].id);
    assert(listUserConversations(user1.id).length === 0, 'Single conversation deleted');

    await addConversation({
      userId: user1.id,
      provider: 'mock',
      model: 'mock-ai-assistant',
      originalPrompt: 'Altro test',
      anonymizedPrompt: 'Altro test',
      rawAiResponse: 'Ok',
      restoredAiResponse: 'Ok',
      mappingsCount: 0,
      tokensUsed: { promptTokens: 2, completionTokens: 2, totalTokens: 4 },
    });
    const cleared = await clearUserConversations(user1.id);
    assert(cleared === 1 && listUserConversations(user1.id).length === 0, 'Clear history works');

    console.log('\n--- BACKEND TEST 5: LDAP FILTER ESCAPING, PROVISIONING & SESSIONS ---');
    const escaped = escapeLdapFilter('admin*)(|(uid=*)\\');
    assert(escaped === 'admin\\2a\\29\\28|\\28uid=\\2a\\29\\5c', 'RFC 4515 LDAP filter injection escaped');

    const ldapUser = await upsertLdapUser({
      username: 'ad.user',
      displayName: 'AD User',
      email: 'ad.user@corp.local',
      role: 'user',
      autoCreate: true,
    });
    assert(ldapUser.authSource === 'ldap' && ldapUser.active, 'JIT LDAP user provisioned');

    await updateGlobalSettings({
      ldap: {
        enabled: true,
        url: 'ldaps://dc01.corp.local:636',
        baseDN: 'DC=corp,DC=local',
        bindDN: 'CN=svc,DC=corp,DC=local',
        bindPassword: 'ServiceSecretPassword!',
      },
    });
    const adminView = getAdminSettingsView();
    assert(adminView.ldap.enabled && adminView.ldap.hasBindPassword, 'LDAP bind password stored securely');
    assert(!('bindPasswordEnc' in adminView.ldap), 'Encrypted bindPasswordEnc not leaked to admin view');

    const ses = await createSession(ldapUser.id, 60_000);
    assert(Boolean(getSessionAndUser(ses.id)), 'Session lookup works');

    await deleteUser(ldapUser.id);
    assert(getSessionAndUser(ses.id) === null, 'Deleting user revokes sessions');

    console.log('\nALL BACKEND TESTS PASSED PERFECTLY!');
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
