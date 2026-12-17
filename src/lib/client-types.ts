import { CustomRule, EntityType } from './anonymizer/types';

export type UserRole = 'admin' | 'user';
export type AuthSource = 'local' | 'ldap';
export type AiProviderId = 'openai' | 'anthropic' | 'mock';
export type ApiKeySourcePref = 'auto' | 'account' | 'global' | 'manual';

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

export interface AdminLdapView {
  enabled: boolean;
  url: string;
  baseDN: string;
  bindDN: string;
  hasBindPassword: boolean;
  userSearchFilter: string;
  adminGroupDN: string;
  allowedGroupDN: string;
  defaultDomain: string;
  tlsRejectUnauthorized: boolean;
  autoCreateUsers: boolean;
}

export interface AdminSettingsView extends PublicSettings {
  ldap: AdminLdapView;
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
