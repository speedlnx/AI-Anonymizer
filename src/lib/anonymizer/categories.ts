import { EntityType } from './types';

export interface EntityCategoryMeta {
  type: EntityType;
  label: string;
  description: string;
  example: string;
}

export const ENTITY_CATEGORIES: EntityCategoryMeta[] = [
  {
    type: 'CODICE_FISCALE',
    label: 'Codice Fiscale',
    description: 'Codici fiscali italiani con validazione formato e omocodie (DM 23/12/1976)',
    example: 'RSSMRA85M01H501Z',
  },
  {
    type: 'PARTITA_IVA',
    label: 'Partita IVA',
    description: 'Partite IVA italiane a 11 cifre (con o senza prefisso IT) e checksum',
    example: 'IT01234567897',
  },
  {
    type: 'IBAN',
    label: 'IBAN',
    description: 'IBAN italiani (27 caratteri) e internazionali con verifica MOD-97',
    example: 'IT60X0542811101000000123456',
  },
  {
    type: 'BANK_CODE',
    label: 'Codici Bancari (ABI / CAB / SWIFT)',
    description: 'Codici bancari italiani ABI/CAB e identificativi internazionali SWIFT/BIC',
    example: 'ABI 05428 / UNCRITMM',
  },
  {
    type: 'CREDIT_CARD',
    label: 'Carta di Credito',
    description: 'Numeri di carte Visa, MasterCard, Amex, Diners validati con algoritmo di Luhn',
    example: '4532 0151 1283 0366',
  },
  {
    type: 'DOCUMENT_ID',
    label: 'Documenti d’Identità IT',
    description: 'Carta d’Identità Elettronica (CIE 3.0), cartacea, Passaporto e Patente',
    example: 'CA12345AA',
  },
  {
    type: 'EMAIL',
    label: 'Indirizzo Email',
    description: 'Indirizzi di posta elettronica standard RFC 5322',
    example: 'mario.rossi@azienda.it',
  },
  {
    type: 'PHONE',
    label: 'Numero Telefonico',
    description: 'Numeri mobili italiani (3xx), fissi (0xx) e prefissi internazionali (+39 / +xx)',
    example: '+39 347 1234567',
  },
  {
    type: 'URL',
    label: 'URL Web',
    description: 'Collegamenti HTTP, HTTPS, FTP e indirizzi web con percorsi o token',
    example: 'https://portale.esempio.it/login',
  },
  {
    type: 'IP_ADDRESS',
    label: 'Indirizzo IP',
    description: 'Indirizzi di rete IPv4 (con eventuale porta) e IPv6',
    example: '192.168.1.100',
  },
  {
    type: 'MAC_ADDRESS',
    label: 'MAC Address',
    description: 'Indirizzi fisici di schede di rete in formato esadecimale',
    example: '00:1B:44:11:3A:B7',
  },
  {
    type: 'UUID',
    label: 'UUID / GUID',
    description: 'Identificativi univoci universali in formato standard 8-4-4-4-12',
    example: '123e4567-e89b-12d3-a456-426614174000',
  },
  {
    type: 'API_KEY',
    label: 'Chiavi API & Token',
    description: 'Secret OpenAI, Anthropic, AWS, GitHub, Stripe, JWT Bearer e password inline',
    example: 'sk-proj-abc123...',
  },
];

export const ALL_BUILTIN_ENTITY_TYPES: EntityType[] = ENTITY_CATEGORIES.map((c) => c.type);

const VALID_ENTITY_TYPES = new Set<EntityType>([
  ...ALL_BUILTIN_ENTITY_TYPES,
  'CUSTOM',
]);

export function isValidEntityType(value: string): value is EntityType {
  return VALID_ENTITY_TYPES.has(value as EntityType);
}
