'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ShieldCheck,
  ArrowLeft,
  User as UserIcon,
  Key,
  History,
  Users,
  Filter,
  Globe,
  Building2,
  LogOut,
  CheckCircle2,
  AlertTriangle,
  Plus,
  Trash2,
  RefreshCw,
  Search,
  Lock,
  Unlock,
  Eye,
  EyeOff,
  BookOpen,
  Play,
  ArrowUpRight,
  ToggleLeft,
  ToggleRight,
} from 'lucide-react';
import {
  AdminLdapView,
  AdminSettingsView,
  PublicConversation,
  PublicSettings,
  PublicUser,
} from '@/lib/client-types';
import { ENTITY_CATEGORIES } from '@/lib/anonymizer/categories';
import { EntityType } from '@/lib/anonymizer/types';
import { renderMarkdownToHtml } from '@/lib/markdown';

type TabId =
  | 'account'
  | 'keys'
  | 'history'
  | 'users'
  | 'categories'
  | 'global-keys'
  | 'ldap';

function AdminPanelContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<PublicUser | null>(null);
  const [publicSettings, setPublicSettings] = useState<PublicSettings | null>(null);
  const [adminSettings, setAdminSettings] = useState<AdminSettingsView | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>(
    () => (searchParams.get('tab') as TabId | null) || 'account'
  );

  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);

  // Account form
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Personal API keys form
  const [personalOpenaiInput, setPersonalOpenaiInput] = useState('');
  const [personalAnthropicInput, setPersonalAnthropicInput] = useState('');
  const [showPersonalKeys, setShowPersonalKeys] = useState(false);

  // History state
  const [conversations, setConversations] = useState<PublicConversation[]>([]);
  const [historySearch, setHistorySearch] = useState('');
  const [selectedConv, setSelectedConv] = useState<PublicConversation | null>(null);
  const [convViewTab, setConvViewTab] = useState<'restored' | 'raw' | 'original' | 'anonymized'>(
    'restored'
  );

  // Admin: Users management
  const [usersList, setUsersList] = useState<PublicUser[]>([]);
  const [newUserUsername, setNewUserUsername] = useState('');
  const [newUserDisplayName, setNewUserDisplayName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserRole, setNewUserRole] = useState<'user' | 'admin'>('user');
  const [newUserAuthSource, setNewUserAuthSource] = useState<'local' | 'ldap'>('local');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [resetPwdUserId, setResetPwdUserId] = useState<string | null>(null);
  const [resetPwdValue, setResetPwdValue] = useState('');

  // Admin: Global keys & policy
  const [globalOpenaiInput, setGlobalOpenaiInput] = useState('');
  const [globalAnthropicInput, setGlobalAnthropicInput] = useState('');
  const [showGlobalKeys, setShowGlobalKeys] = useState(false);
  const [allowUserApiKeys, setAllowUserApiKeys] = useState(true);
  const [allowUserHistory, setAllowUserHistory] = useState(true);

  // Admin: Excluded Categories
  const [excludedCategories, setExcludedCategories] = useState<EntityType[]>([]);

  // Admin: LDAP Config
  const [ldapForm, setLdapForm] = useState<AdminLdapView>({
    enabled: false,
    url: '',
    baseDN: '',
    bindDN: '',
    hasBindPassword: false,
    userSearchFilter:
      '(&(objectClass=user)(objectCategory=person)(|(sAMAccountName={{username}})(userPrincipalName={{username}})(mail={{username}})))',
    adminGroupDN: '',
    allowedGroupDN: '',
    defaultDomain: '',
    tlsRejectUnauthorized: true,
    autoCreateUsers: true,
  });
  const [ldapBindPassword, setLdapBindPassword] = useState('');
  const [ldapTestUsername, setLdapTestUsername] = useState('');
  const [ldapTestPassword, setLdapTestPassword] = useState('');
  const [ldapTestResult, setLdapTestResult] = useState<{
    ok: boolean;
    message: string;
    details?: string;
  } | null>(null);
  const [testingLdap, setTestingLdap] = useState(false);

  const notify = (msg: string) => {
    setBannerError(null);
    setBannerSuccess(msg);
  };

  const notifyError = (msg: string) => {
    setBannerSuccess(null);
    setBannerError(msg);
  };

  const loadData = useCallback(async (showSpinner = true) => {
    if (showSpinner) setLoading(true);
    try {
      const meRes = await fetch('/api/auth/me');
      if (meRes.status === 401) {
        router.replace('/login?next=/admin');
        return;
      }
      const meData = await meRes.json();
      const loadedUser: PublicUser = meData.user;
      const loadedPubSettings: PublicSettings = meData.settings;
      setUser(loadedUser);
      setPublicSettings(loadedPubSettings);
      setDisplayName(loadedUser.displayName);
      setEmail(loadedUser.email);

      const histRes = await fetch('/api/history');
      if (histRes.ok) {
        const histData = await histRes.json();
        setConversations(histData.conversations || []);
      }

      if (loadedUser.role === 'admin') {
        const [usersRes, settingsRes] = await Promise.all([
          fetch('/api/admin/users'),
          fetch('/api/admin/settings'),
        ]);
        if (usersRes.ok) {
          const uData = await usersRes.json();
          setUsersList(uData.users || []);
        }
        if (settingsRes.ok) {
          const sData = await settingsRes.json();
          const adm: AdminSettingsView = sData.settings;
          setAdminSettings(adm);
          setExcludedCategories(adm.excludedCategories || []);
          setAllowUserApiKeys(adm.allowUserApiKeys);
          setAllowUserHistory(adm.allowUserHistory);
          setLdapForm(adm.ldap);
        }
      }
    } catch (err) {
      console.error(err);
      notifyError('Errore caricamento dati backend.');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadData(false);
    });
    return () => {
      active = false;
    };
  }, [loadData]);

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.replace('/login');
  };

  // --- ACCOUNT ACTIONS ---
  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/account', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayName, email }),
      });
      const data = await res.json();
      if (!res.ok) return notifyError(data.error || 'Errore salvataggio profilo.');
      setUser(data.user);
      notify('Profilo aggiornato correttamente.');
    } catch {
      notifyError('Errore di rete.');
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      return notifyError('La nuova password e la conferma non coincidono.');
    }
    try {
      const res = await fetch('/api/account', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) return notifyError(data.error || 'Errore cambio password.');
      setUser(data.user);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      notify('Password aggiornata con successo.');
    } catch {
      notifyError('Errore di rete.');
    }
  };

  const handleToggleMyHistory = async () => {
    if (!user) return;
    try {
      const res = await fetch('/api/account', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ historyEnabled: !user.historyEnabled }),
      });
      const data = await res.json();
      if (!res.ok) return notifyError(data.error || 'Impossibile aggiornare la preferenza.');
      setUser(data.user);
      notify(
        data.user.historyEnabled
          ? 'Salvataggio automatico della cronologia ATTIVATO per il tuo account.'
          : 'Salvataggio automatico della cronologia DISATTIVATO.'
      );
    } catch {
      notifyError('Errore di rete.');
    }
  };

  // --- PERSONAL KEYS ---
  const handleSavePersonalKeys = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload: Record<string, string> = {};
    if (personalOpenaiInput.trim()) payload.openai = personalOpenaiInput.trim();
    if (personalAnthropicInput.trim()) payload.anthropic = personalAnthropicInput.trim();
    if (Object.keys(payload).length === 0) {
      return notifyError('Inserisci almeno una chiave API da salvare.');
    }
    try {
      const res = await fetch('/api/account/api-keys', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) return notifyError(data.error || 'Errore salvataggio chiavi.');
      setUser(data.user);
      setPersonalOpenaiInput('');
      setPersonalAnthropicInput('');
      localStorage.removeItem('anonymizer_ai_key');
      notify('Chiavi API personali salvate in modo cifrato sul server.');
    } catch {
      notifyError('Errore di rete.');
    }
  };

  const handleDeletePersonalKey = async (provider: 'openai' | 'anthropic') => {
    try {
      const res = await fetch('/api/account/api-keys', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [provider]: null }),
      });
      const data = await res.json();
      if (!res.ok) return notifyError(data.error || 'Errore rimozione chiave.');
      setUser(data.user);
      notify(`Chiave personale ${provider === 'openai' ? 'OpenAI' : 'Anthropic'} rimossa.`);
    } catch {
      notifyError('Errore di rete.');
    }
  };

  // --- HISTORY ACTIONS ---
  const filteredConversations = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.originalPrompt.toLowerCase().includes(q) ||
        c.restoredAiResponse.toLowerCase().includes(q) ||
        c.model.toLowerCase().includes(q)
    );
  }, [conversations, historySearch]);

  const handleDeleteConversation = async (id: string) => {
    const res = await fetch(`/api/history/${id}`, { method: 'DELETE' });
    if (res.ok) {
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (selectedConv?.id === id) setSelectedConv(null);
      notify('Conversazione eliminata dalla cronologia.');
    }
  };

  const handleClearHistory = async () => {
    if (!window.confirm('Eliminare definitivamente tutta la tua cronologia conversazioni?')) {
      return;
    }
    const res = await fetch('/api/history', { method: 'DELETE' });
    if (res.ok) {
      setConversations([]);
      setSelectedConv(null);
      notify('Cronologia svuotata completamente.');
    }
  };

  const handleLoadIntoEditor = (conv: PublicConversation) => {
    sessionStorage.setItem('ai_anonymizer_load_prompt', conv.originalPrompt);
    router.push('/');
  };

  // --- ADMIN: USERS ---
  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: newUserUsername,
          displayName: newUserDisplayName,
          email: newUserEmail,
          role: newUserRole,
          authSource: newUserAuthSource,
          password: newUserAuthSource === 'local' ? newUserPassword : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) return notifyError(data.error || 'Errore creazione utente.');
      setUsersList((prev) => [...prev, data.user]);
      setNewUserUsername('');
      setNewUserDisplayName('');
      setNewUserEmail('');
      setNewUserPassword('');
      notify(`Utente "${data.user.username}" creato con successo.`);
    } catch {
      notifyError('Errore di rete.');
    }
  };

  const handlePatchUser = async (
    targetId: string,
    updates: Record<string, unknown>,
    successMsg: string
  ) => {
    try {
      const res = await fetch(`/api/admin/users/${targetId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      });
      const data = await res.json();
      if (!res.ok) return notifyError(data.error || 'Operazione non riuscita.');
      setUsersList((prev) => prev.map((u) => (u.id === targetId ? data.user : u)));
      if (user?.id === targetId) setUser(data.user);
      notify(successMsg);
    } catch {
      notifyError('Errore di rete.');
    }
  };

  const handleDeleteUser = async (u: PublicUser) => {
    if (!window.confirm(`Eliminare definitivamente l'utente "${u.username}" e i suoi dati?`)) {
      return;
    }
    try {
      const res = await fetch(`/api/admin/users/${u.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) return notifyError(data.error || 'Impossibile eliminare utente.');
      setUsersList((prev) => prev.filter((item) => item.id !== u.id));
      notify(`Utente "${u.username}" eliminato.`);
    } catch {
      notifyError('Errore di rete.');
    }
  };

  // --- ADMIN: SETTINGS ---
  const saveAdminSettings = async (payload: Record<string, unknown>, successMsg: string) => {
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) return notifyError(data.error || 'Errore salvataggio configurazione.');
      const adm: AdminSettingsView = data.settings;
      setAdminSettings(adm);
      setPublicSettings(adm);
      setExcludedCategories(adm.excludedCategories || []);
      setAllowUserApiKeys(adm.allowUserApiKeys);
      setAllowUserHistory(adm.allowUserHistory);
      setLdapForm(adm.ldap);
      notify(successMsg);
    } catch {
      notifyError('Errore di rete.');
    }
  };

  const handleToggleGlobalCategory = (type: EntityType) => {
    const next = excludedCategories.includes(type)
      ? excludedCategories.filter((c) => c !== type)
      : [...excludedCategories, type];
    setExcludedCategories(next);
  };

  const handleSaveGlobalKeysAndPolicies = async (e: React.FormEvent) => {
    e.preventDefault();
    const globalApiKeys: Record<string, string> = {};
    if (globalOpenaiInput.trim()) globalApiKeys.openai = globalOpenaiInput.trim();
    if (globalAnthropicInput.trim()) globalApiKeys.anthropic = globalAnthropicInput.trim();

    await saveAdminSettings(
      {
        allowUserApiKeys,
        allowUserHistory,
        ...(Object.keys(globalApiKeys).length > 0 ? { globalApiKeys } : {}),
      },
      'Chiavi AI globali e policy aziendali salvate con successo.'
    );
    setGlobalOpenaiInput('');
    setGlobalAnthropicInput('');
  };

  const handleClearGlobalKey = async (provider: 'openai' | 'anthropic') => {
    await saveAdminSettings(
      { globalApiKeys: { [provider]: null } },
      `Chiave globale ${provider === 'openai' ? 'OpenAI' : 'Anthropic'} rimossa.`
    );
  };

  // --- ADMIN: LDAP ---
  const handleSaveLdap = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveAdminSettings(
      {
        ldap: {
          ...ldapForm,
          ...(ldapBindPassword.trim() ? { bindPassword: ldapBindPassword.trim() } : {}),
        },
      },
      'Configurazione Active Directory / LDAP salvata.'
    );
    setLdapBindPassword('');
  };

  const handleTestLdap = async (mode: 'connection' | 'user') => {
    setTestingLdap(true);
    setLdapTestResult(null);
    try {
      const res = await fetch('/api/admin/ldap/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          ldap: {
            ...ldapForm,
            ...(ldapBindPassword.trim() ? { bindPassword: ldapBindPassword.trim() } : {}),
          },
          testUsername: ldapTestUsername,
          testPassword: ldapTestPassword,
        }),
      });
      const data = await res.json();
      setLdapTestResult({
        ok: Boolean(data.ok),
        message: data.message || 'Esito sconosciuto.',
        details: typeof data.details === 'string' ? data.details : undefined,
      });
    } catch {
      setLdapTestResult({ ok: false, message: 'Errore di rete durante il test LDAP.' });
    } finally {
      setTestingLdap(false);
    }
  };

  const selectedConvMarkdownHtml = useMemo(() => {
    if (!selectedConv) return '';
    return renderMarkdownToHtml(
      convViewTab === 'restored' ? selectedConv.restoredAiResponse : selectedConv.rawAiResponse
    );
  }, [selectedConv, convViewTab]);

  if (loading || !user) {
    return (
      <div className="min-h-screen bg-slate-100 dark:bg-slate-950 flex items-center justify-center text-sm text-slate-500">
        Caricamento pannello Backend...
      </div>
    );
  }

  const isAdmin = user.role === 'admin';

  const tabs: Array<{ id: TabId; label: string; icon: React.ReactNode; adminOnly?: boolean }> = [
    { id: 'account', label: 'Il mio Account', icon: <UserIcon className="w-4 h-4" /> },
    { id: 'keys', label: 'Chiavi AI Account', icon: <Key className="w-4 h-4" /> },
    { id: 'history', label: 'Cronologia', icon: <History className="w-4 h-4" /> },
    { id: 'users', label: 'Gestione Utenti', icon: <Users className="w-4 h-4" />, adminOnly: true },
    {
      id: 'categories',
      label: 'Categorie Globali',
      icon: <Filter className="w-4 h-4" />,
      adminOnly: true,
    },
    {
      id: 'global-keys',
      label: 'Chiavi AI Globali',
      icon: <Globe className="w-4 h-4" />,
      adminOnly: true,
    },
    {
      id: 'ldap',
      label: 'Windows AD / LDAP',
      icon: <Building2 className="w-4 h-4" />,
      adminOnly: true,
    },
  ];

  return (
    <div className="min-h-screen bg-slate-100/70 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Header */}
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-emerald-600 to-teal-500 flex items-center justify-center text-white shadow-sm">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <span>Backend & Gestione {isAdmin ? 'Amministratore' : 'Account'}</span>
                <span className="px-2 py-0.5 text-[10px] font-bold uppercase rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                  {user.username} ({user.role})
                </span>
              </h1>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Configurazione sicurezza, chiavi API, cronologia cifrata e autenticazione aziendale
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/manuale"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700"
            >
              <BookOpen className="w-3.5 h-3.5 text-indigo-500" />
              <span>Manuale</span>
            </Link>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Torna all’Editor</span>
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Esci</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-5 flex-1">
        {/* Notifications */}
        {user.mustChangePassword && (
          <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              <strong>Cambio password consigliato:</strong> stai usando la password iniziale
              predefinita. Aggiornala nella sezione <em>Il mio Account</em>.
            </span>
          </div>
        )}

        {bannerSuccess && (
          <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{bannerSuccess}</span>
          </div>
        )}

        {bannerError && (
          <div className="p-3.5 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-800 dark:text-red-200 text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{bannerError}</span>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-1.5 bg-white dark:bg-slate-900 p-1.5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
          {tabs
            .filter((t) => !t.adminOnly || isAdmin)
            .map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setActiveTab(t.id);
                  setBannerError(null);
                  setBannerSuccess(null);
                }}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
                  activeTab === t.id
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            ))}
        </div>

        {/* TAB: ACCOUNT */}
        {activeTab === 'account' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <form
              onSubmit={handleSaveProfile}
              className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xs"
            >
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                <h2 className="text-sm font-bold">Informazioni Profilo</h2>
                <span className="px-2 py-0.5 text-[10px] font-bold uppercase rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                  Origine: {user.authSource === 'ldap' ? 'Active Directory / LDAP' : 'Locale'}
                </span>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                  Username
                </label>
                <input
                  type="text"
                  disabled
                  value={user.username}
                  className="w-full px-3 py-2 text-xs bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-500"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                  Nome Visualizzato
                </label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                  Email
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nome@azienda.it"
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl"
                />
              </div>

              <button
                type="submit"
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold transition-colors"
              >
                Salva Profilo
              </button>
            </form>

            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xs">
              <div className="border-b border-slate-100 dark:border-slate-800 pb-3">
                <h2 className="text-sm font-bold">Sicurezza & Cambio Password</h2>
              </div>

              {user.authSource === 'ldap' ? (
                <div className="p-4 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 text-xs text-blue-800 dark:text-blue-200">
                  Il tuo account utilizza l’autenticazione centralizzata{' '}
                  <strong>Windows Active Directory / LDAP</strong>. La password si modifica
                  direttamente tramite i sistemi di dominio aziendali.
                </div>
              ) : (
                <form onSubmit={handleChangePassword} className="space-y-3">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                      Password Attuale
                    </label>
                    <input
                      type="password"
                      required
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                      Nuova Password (min. 6 caratteri)
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                      Conferma Nuova Password
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-slate-900 dark:bg-white text-white dark:text-slate-900 rounded-xl text-xs font-bold hover:opacity-90"
                  >
                    Aggiorna Password
                  </button>
                </form>
              )}
            </div>
          </div>
        )}

        {/* TAB: PERSONAL API KEYS */}
        {activeTab === 'keys' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <form
              onSubmit={handleSavePersonalKeys}
              className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xs"
            >
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                <div>
                  <h2 className="text-sm font-bold">Chiavi API Personali (Account)</h2>
                  <p className="text-[11px] text-slate-500">
                    Cifrate lato server (AES-256-GCM) e valide su qualsiasi dispositivo del tuo
                    account.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPersonalKeys(!showPersonalKeys)}
                  className="text-xs text-slate-500 hover:text-slate-800 flex items-center gap-1"
                >
                  {showPersonalKeys ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  <span>{showPersonalKeys ? 'Nascondi' : 'Mostra'}</span>
                </button>
              </div>

              {!publicSettings?.allowUserApiKeys && !isAdmin && (
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-200">
                  L’amministratore ha disabilitato le chiavi personali. L’applicazione utilizzerà
                  automaticamente le chiavi aziendali globali.
                </div>
              )}

              <div className="space-y-2 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold">OpenAI (ChatGPT)</span>
                  {user.hasPersonalOpenai ? (
                    <div className="flex items-center gap-2">
                      <code className="text-[11px] text-emerald-700 dark:text-emerald-300 bg-emerald-100/80 dark:bg-emerald-950 px-2 py-0.5 rounded">
                        {user.personalOpenaiPreview}
                      </code>
                      <button
                        type="button"
                        onClick={() => handleDeletePersonalKey('openai')}
                        className="text-red-500 hover:text-red-700 text-[11px] font-semibold"
                      >
                        Rimuovi
                      </button>
                    </div>
                  ) : (
                    <span className="text-[11px] text-slate-400">Non salvata</span>
                  )}
                </div>
                <input
                  type={showPersonalKeys ? 'text' : 'password'}
                  disabled={!publicSettings?.allowUserApiKeys && !isAdmin}
                  value={personalOpenaiInput}
                  onChange={(e) => setPersonalOpenaiInput(e.target.value)}
                  placeholder="Inserisci nuova chiave sk-proj-... per impostarla o sostituirla"
                  className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl disabled:opacity-50"
                />
              </div>

              <div className="space-y-2 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold">Anthropic (Claude)</span>
                  {user.hasPersonalAnthropic ? (
                    <div className="flex items-center gap-2">
                      <code className="text-[11px] text-emerald-700 dark:text-emerald-300 bg-emerald-100/80 dark:bg-emerald-950 px-2 py-0.5 rounded">
                        {user.personalAnthropicPreview}
                      </code>
                      <button
                        type="button"
                        onClick={() => handleDeletePersonalKey('anthropic')}
                        className="text-red-500 hover:text-red-700 text-[11px] font-semibold"
                      >
                        Rimuovi
                      </button>
                    </div>
                  ) : (
                    <span className="text-[11px] text-slate-400">Non salvata</span>
                  )}
                </div>
                <input
                  type={showPersonalKeys ? 'text' : 'password'}
                  disabled={!publicSettings?.allowUserApiKeys && !isAdmin}
                  value={personalAnthropicInput}
                  onChange={(e) => setPersonalAnthropicInput(e.target.value)}
                  placeholder="Inserisci nuova chiave sk-ant-... per impostarla o sostituirla"
                  className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl disabled:opacity-50"
                />
              </div>

              {(publicSettings?.allowUserApiKeys || isAdmin) && (
                <button
                  type="submit"
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold"
                >
                  Salva Chiavi Personali
                </button>
              )}
            </form>

            {/* Read-only Global Keys Availability */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xs">
              <div className="border-b border-slate-100 dark:border-slate-800 pb-3">
                <h2 className="text-sm font-bold">Stato Chiavi Globali Aziendali</h2>
                <p className="text-[11px] text-slate-500">
                  Se configurate dall’amministratore, puoi usare OpenAI/Claude senza inserire chiavi
                  personali.
                </p>
              </div>

              <div className="space-y-3 text-xs">
                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <div>
                    <div className="font-bold">OpenAI Globale</div>
                    <div className="text-[11px] text-slate-500">
                      Utilizzata automaticamente se non hai una chiave personale OpenAI
                    </div>
                  </div>
                  {publicSettings?.hasGlobalOpenai ? (
                    <span className="px-2.5 py-1 rounded-lg bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 font-mono text-[11px]">
                      Attiva ({publicSettings.globalOpenaiPreview})
                    </span>
                  ) : (
                    <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 text-[11px]">
                      Non configurata
                    </span>
                  )}
                </div>

                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <div>
                    <div className="font-bold">Anthropic Claude Globale</div>
                    <div className="text-[11px] text-slate-500">
                      Utilizzata automaticamente se non hai una chiave personale Anthropic
                    </div>
                  </div>
                  {publicSettings?.hasGlobalAnthropic ? (
                    <span className="px-2.5 py-1 rounded-lg bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 font-mono text-[11px]">
                      Attiva ({publicSettings.globalAnthropicPreview})
                    </span>
                  ) : (
                    <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 text-[11px]">
                      Non configurata
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB: HISTORY */}
        {activeTab === 'history' && (
          <div className="space-y-4">
            {/* Activation Toggle Card */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 flex flex-wrap items-center justify-between gap-4 shadow-xs">
              <div className="space-y-1 max-w-2xl">
                <h2 className="text-sm font-bold flex items-center gap-2">
                  <History className="w-4 h-4 text-indigo-500" />
                  <span>Salvataggio Automatico Cronologia Conversazioni</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Quando attivo, ogni conversazione inviata all’AI viene memorizzata nel tuo
                  storico privato (prompt originale e risposta ripristinata cifrati AES-256-GCM sul
                  server). Solo il tuo account può visualizzarla.
                </p>
              </div>

              <button
                type="button"
                disabled={!publicSettings?.allowUserHistory && !isAdmin}
                onClick={handleToggleMyHistory}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold border transition-all disabled:opacity-50 ${
                  user.historyEnabled
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                    : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                {user.historyEnabled ? (
                  <>
                    <ToggleRight className="w-5 h-5 text-emerald-500" />
                    <span>Salvataggio ATTIVO</span>
                  </>
                ) : (
                  <>
                    <ToggleLeft className="w-5 h-5 text-slate-400" />
                    <span>Salvataggio DISATTIVO</span>
                  </>
                )}
              </button>
            </div>

            {!publicSettings?.allowUserHistory && !isAdmin && (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-200">
                L’amministratore ha disabilitato globalmente il salvataggio di nuove conversazioni.
              </div>
            )}

            {/* History Explorer */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 shadow-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    Conversazioni Salvate ({filteredConversations.length})
                  </span>
                  {conversations.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearHistory}
                      className="text-[11px] text-red-600 hover:underline font-medium"
                    >
                      Svuota Tutto
                    </button>
                  )}
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    placeholder="Cerca nei prompt o nelle risposte..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>

                <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
                  {filteredConversations.length === 0 ? (
                    <div className="text-center py-8 text-xs text-slate-400">
                      Nessuna conversazione salvata.
                    </div>
                  ) : (
                    filteredConversations.map((c) => (
                      <div
                        key={c.id}
                        onClick={() => setSelectedConv(c)}
                        className={`p-3 rounded-xl border cursor-pointer transition-all ${
                          selectedConv?.id === c.id
                            ? 'border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/30'
                            : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="text-xs font-semibold text-slate-900 dark:text-white line-clamp-2">
                            {c.title}
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteConversation(c.id);
                            }}
                            className="p-1 text-slate-400 hover:text-red-600 rounded"
                            title="Elimina conversazione"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
                          <span>{new Date(c.createdAt).toLocaleString('it-IT')}</span>
                          <span>•</span>
                          <span className="font-mono">{c.model}</span>
                          <span>•</span>
                          <span>{c.tokensUsed.totalTokens} tok</span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs min-h-[360px] flex flex-col">
                {!selectedConv ? (
                  <div className="flex-1 flex flex-col items-center justify-center text-xs text-slate-400 text-center p-6">
                    <History className="w-8 h-8 mb-2 opacity-40" />
                    Seleziona una conversazione dall’elenco a sinistra per visualizzare prompt,
                    testo anonimizzato e risposta AI ripristinata.
                  </div>
                ) : (
                  <div className="space-y-3 flex-1 flex flex-col">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                      <div>
                        <div className="text-xs font-bold text-slate-900 dark:text-white">
                          {selectedConv.model} ({selectedConv.provider})
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {new Date(selectedConv.createdAt).toLocaleString('it-IT')} •{' '}
                          {selectedConv.mappingsCount} entità protette
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleLoadIntoEditor(selectedConv)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
                      >
                        <ArrowUpRight className="w-3.5 h-3.5" />
                        <span>Ricarica nell’Editor</span>
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-1 text-xs">
                      {(
                        [
                          { id: 'restored', label: 'Risposta Ripristinata' },
                          { id: 'raw', label: 'Risposta Grezza AI' },
                          { id: 'original', label: 'Prompt Originale' },
                          { id: 'anonymized', label: 'Prompt Anonimizzato' },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setConvViewTab(tab.id)}
                          className={`px-2.5 py-1 rounded-lg font-medium ${
                            convViewTab === tab.id
                              ? 'bg-indigo-600 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    <div className="flex-1 overflow-y-auto max-h-[380px] p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 text-xs">
                      {convViewTab === 'restored' || convViewTab === 'raw' ? (
                        <div
                          className="markdown-body"
                          dangerouslySetInnerHTML={{ __html: selectedConvMarkdownHtml }}
                        />
                      ) : (
                        <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed">
                          {convViewTab === 'original'
                            ? selectedConv.originalPrompt
                            : selectedConv.anonymizedPrompt}
                        </pre>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB: ADMIN USERS */}
        {activeTab === 'users' && isAdmin && (
          <div className="space-y-5">
            <form
              onSubmit={handleCreateUser}
              className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xs"
            >
              <h2 className="text-sm font-bold flex items-center gap-2">
                <Plus className="w-4 h-4 text-emerald-500" />
                <span>Crea Nuovo Utente</span>
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                <input
                  type="text"
                  required
                  placeholder="Username (es. mario.rossi)"
                  value={newUserUsername}
                  onChange={(e) => setNewUserUsername(e.target.value)}
                  className="px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl"
                />
                <input
                  type="text"
                  placeholder="Nome completo (es. Mario Rossi)"
                  value={newUserDisplayName}
                  onChange={(e) => setNewUserDisplayName(e.target.value)}
                  className="px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl"
                />
                <input
                  type="email"
                  placeholder="Email (opzionale)"
                  value={newUserEmail}
                  onChange={(e) => setNewUserEmail(e.target.value)}
                  className="px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl"
                />
                <select
                  value={newUserRole}
                  onChange={(e) => setNewUserRole(e.target.value as 'user' | 'admin')}
                  className="px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl"
                >
                  <option value="user">Ruolo: Utente Standard</option>
                  <option value="admin">Ruolo: Amministratore</option>
                </select>
                <select
                  value={newUserAuthSource}
                  onChange={(e) => setNewUserAuthSource(e.target.value as 'local' | 'ldap')}
                  className="px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl"
                >
                  <option value="local">Autenticazione: Locale</option>
                  <option value="ldap">Autenticazione: Windows AD / LDAP</option>
                </select>
                {newUserAuthSource === 'local' && (
                  <input
                    type="password"
                    required
                    minLength={6}
                    placeholder="Password iniziale (min. 6 car.)"
                    value={newUserPassword}
                    onChange={(e) => setNewUserPassword(e.target.value)}
                    className="px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl"
                  />
                )}
              </div>
              <button
                type="submit"
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold"
              >
                Aggiungi Utente
              </button>
            </form>

            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs overflow-x-auto">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-bold">Utenti Registrati ({usersList.length})</h2>
                <button
                  type="button"
                  onClick={() => void loadData(true)}
                  className="text-xs text-slate-500 hover:text-slate-800 inline-flex items-center gap-1"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Aggiorna
                </button>
              </div>
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="pb-2">Utente</th>
                    <th className="pb-2">Origine</th>
                    <th className="pb-2">Ruolo</th>
                    <th className="pb-2">Stato</th>
                    <th className="pb-2">Cronologia</th>
                    <th className="pb-2">Chiavi Personali</th>
                    <th className="pb-2 text-right">Azioni</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {usersList.map((u) => (
                    <tr key={u.id}>
                      <td className="py-3">
                        <div className="font-bold text-slate-900 dark:text-white">
                          {u.displayName}{' '}
                          <span className="font-mono font-normal text-slate-500">
                            (@{u.username})
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400">{u.email || '—'}</div>
                      </td>
                      <td className="py-3">
                        <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold uppercase">
                          {u.authSource}
                        </span>
                      </td>
                      <td className="py-3">
                        <button
                          type="button"
                          onClick={() =>
                            handlePatchUser(
                              u.id,
                              { role: u.role === 'admin' ? 'user' : 'admin' },
                              `Ruolo aggiornato per ${u.username}.`
                            )
                          }
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase border ${
                            u.role === 'admin'
                              ? 'bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800'
                              : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {u.role}
                        </button>
                      </td>
                      <td className="py-3">
                        <button
                          type="button"
                          onClick={() =>
                            handlePatchUser(
                              u.id,
                              { active: !u.active },
                              `Stato account aggiornato per ${u.username}.`
                            )
                          }
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold ${
                            u.active
                              ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
                              : 'bg-red-100 dark:bg-red-950 text-red-700 dark:text-red-300'
                          }`}
                        >
                          {u.active ? (
                            <>
                              <Unlock className="w-3 h-3" /> Attivo
                            </>
                          ) : (
                            <>
                              <Lock className="w-3 h-3" /> Sospeso
                            </>
                          )}
                        </button>
                      </td>
                      <td className="py-3">
                        <button
                          type="button"
                          onClick={() =>
                            handlePatchUser(
                              u.id,
                              { historyEnabled: !u.historyEnabled },
                              `Cronologia ${!u.historyEnabled ? 'attivata' : 'disattivata'} per ${u.username}.`
                            )
                          }
                          className="text-[11px] underline text-slate-600 dark:text-slate-300"
                        >
                          {u.historyEnabled ? 'Attiva' : 'Disattiva'}
                        </button>
                      </td>
                      <td className="py-3 text-[11px] font-mono text-slate-500">
                        {[
                          u.hasPersonalOpenai ? 'OpenAI' : null,
                          u.hasPersonalAnthropic ? 'Claude' : null,
                        ]
                          .filter(Boolean)
                          .join(', ') || 'Usa globali'}
                      </td>
                      <td className="py-3 text-right space-x-2">
                        {u.authSource === 'local' && (
                          <button
                            type="button"
                            onClick={() => {
                              setResetPwdUserId(resetPwdUserId === u.id ? null : u.id);
                              setResetPwdValue('');
                            }}
                            className="text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline"
                          >
                            Reset PWD
                          </button>
                        )}
                        {u.id !== user.id && (
                          <button
                            type="button"
                            onClick={() => handleDeleteUser(u)}
                            className="text-[11px] text-red-600 hover:underline"
                          >
                            Elimina
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {resetPwdUserId && (
                <div className="mt-4 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold">Imposta nuova password locale:</span>
                  <input
                    type="password"
                    minLength={6}
                    value={resetPwdValue}
                    onChange={(e) => setResetPwdValue(e.target.value)}
                    placeholder="Nuova password (min. 6 car.)"
                    className="px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      await handlePatchUser(
                        resetPwdUserId,
                        { password: resetPwdValue, mustChangePassword: true },
                        'Password reimpostata con successo.'
                      );
                      setResetPwdUserId(null);
                      setResetPwdValue('');
                    }}
                    className="px-3 py-1.5 bg-indigo-600 text-white rounded-lg font-bold"
                  >
                    Conferma
                  </button>
                  <button
                    type="button"
                    onClick={() => setResetPwdUserId(null)}
                    className="px-2 py-1.5 text-slate-500"
                  >
                    Annulla
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB: ADMIN GLOBAL CATEGORIES */}
        {activeTab === 'categories' && isAdmin && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h2 className="text-sm font-bold">
                  Esclusione Globale Categorie di Etichette ({excludedCategories.length} escluse)
                </h2>
                <p className="text-xs text-slate-500">
                  Disattiva una categoria (es. <em>Numero Telefonico</em>, <em>Carta di Credito</em>
                  ) per escluderla dal rilevamento e dall’anonimizzazione per tutti gli utenti.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setExcludedCategories([])}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Attiva Tutte
                </button>
                <button
                  type="button"
                  onClick={() =>
                    saveAdminSettings(
                      { excludedCategories },
                      'Esclusioni globali di categoria salvate e applicate.'
                    )
                  }
                  className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
                >
                  Salva Regole Globali
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {ENTITY_CATEGORIES.map((cat) => {
                const active = !excludedCategories.includes(cat.type);
                return (
                  <button
                    key={cat.type}
                    type="button"
                    onClick={() => handleToggleGlobalCategory(cat.type)}
                    className={`text-left p-3.5 rounded-2xl border transition-all flex items-start justify-between gap-3 ${
                      active
                        ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/30 dark:bg-emerald-950/15'
                        : 'border-amber-300 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/25'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <span>{cat.label}</span>
                        {!active && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-200 dark:bg-amber-900 text-amber-900 dark:text-amber-200 text-[9px] uppercase">
                            Esclusa
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {cat.description}
                      </p>
                      <code className="text-[10px] text-slate-400 font-mono mt-1 block truncate">
                        {cat.example}
                      </code>
                    </div>
                    <div
                      className={`shrink-0 mt-0.5 w-9 h-5 rounded-full p-0.5 flex items-center transition-colors ${
                        active ? 'bg-emerald-500 justify-end' : 'bg-slate-300 dark:bg-slate-700 justify-start'
                      }`}
                    >
                      <span className="w-4 h-4 rounded-full bg-white shadow-xs" />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB: ADMIN GLOBAL API KEYS & POLICIES */}
        {activeTab === 'global-keys' && isAdmin && (
          <form
            onSubmit={handleSaveGlobalKeysAndPolicies}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-5 shadow-xs max-w-3xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h2 className="text-sm font-bold">Chiavi AI Globali & Policy Utenti</h2>
                <p className="text-xs text-slate-500">
                  Le chiavi globali vengono usate da tutti gli utenti che non hanno impostato una
                  propria chiave personale. Restano cifrate lato server.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGlobalKeys(!showGlobalKeys)}
                className="text-xs text-slate-500 hover:text-slate-800 inline-flex items-center gap-1"
              >
                {showGlobalKeys ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                <span>{showGlobalKeys ? 'Nascondi' : 'Mostra'}</span>
              </button>
            </div>

            <div className="space-y-3">
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold">Chiave Globale OpenAI</span>
                  {adminSettings?.hasGlobalOpenai ? (
                    <div className="flex items-center gap-2">
                      <code className="px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 font-mono text-[11px]">
                        {adminSettings.globalOpenaiPreview}
                      </code>
                      <button
                        type="button"
                        onClick={() => handleClearGlobalKey('openai')}
                        className="text-red-500 hover:underline text-[11px]"
                      >
                        Rimuovi
                      </button>
                    </div>
                  ) : (
                    <span className="text-slate-400 text-[11px]">Non configurata</span>
                  )}
                </div>
                <input
                  type={showGlobalKeys ? 'text' : 'password'}
                  value={globalOpenaiInput}
                  onChange={(e) => setGlobalOpenaiInput(e.target.value)}
                  placeholder="sk-proj-... (lascia vuoto per mantenere quella attuale)"
                  className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl"
                />
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold">Chiave Globale Anthropic Claude</span>
                  {adminSettings?.hasGlobalAnthropic ? (
                    <div className="flex items-center gap-2">
                      <code className="px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 font-mono text-[11px]">
                        {adminSettings.globalAnthropicPreview}
                      </code>
                      <button
                        type="button"
                        onClick={() => handleClearGlobalKey('anthropic')}
                        className="text-red-500 hover:underline text-[11px]"
                      >
                        Rimuovi
                      </button>
                    </div>
                  ) : (
                    <span className="text-slate-400 text-[11px]">Non configurata</span>
                  )}
                </div>
                <input
                  type={showGlobalKeys ? 'text' : 'password'}
                  value={globalAnthropicInput}
                  onChange={(e) => setGlobalAnthropicInput(e.target.value)}
                  placeholder="sk-ant-... (lascia vuoto per mantenere quella attuale)"
                  className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl"
                />
              </div>
            </div>

            <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
              <label className="flex items-center justify-between gap-3 cursor-pointer p-2.5 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <div>
                  <div className="font-semibold">Consenti chiavi API personali per account</div>
                  <div className="text-[11px] text-slate-500">
                    Se disattivato, gli utenti standard possono utilizzare solo le chiavi globali.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={allowUserApiKeys}
                  onChange={(e) => setAllowUserApiKeys(e.target.checked)}
                  className="w-4 h-4 accent-indigo-600"
                />
              </label>

              <label className="flex items-center justify-between gap-3 cursor-pointer p-2.5 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <div>
                  <div className="font-semibold">
                    Consenti agli utenti di attivare la cronologia conversazioni
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Controlla se gli utenti possono abilitare il salvataggio delle proprie chat dal
                    backend.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={allowUserHistory}
                  onChange={(e) => setAllowUserHistory(e.target.checked)}
                  className="w-4 h-4 accent-indigo-600"
                />
              </label>
            </div>

            <button
              type="submit"
              className="px-5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold"
            >
              Salva Impostazioni Globali
            </button>
          </form>
        )}

        {/* TAB: ADMIN WINDOWS AD / LDAP */}
        {activeTab === 'ldap' && isAdmin && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <form
              onSubmit={handleSaveLdap}
              className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xs text-xs"
            >
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                <div>
                  <h2 className="text-sm font-bold">
                    Integrazione Microsoft Active Directory / LDAP
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Consenti l’accesso aziendale tramite credenziali di dominio Windows.
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ldapForm.enabled}
                    onChange={(e) => setLdapForm({ ...ldapForm, enabled: e.target.checked })}
                    className="w-4 h-4 accent-emerald-600"
                  />
                  <span>Abilita LDAP/AD</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2 space-y-1">
                  <label className="font-semibold">URL Server LDAP / LDAPS</label>
                  <input
                    type="text"
                    value={ldapForm.url}
                    onChange={(e) => setLdapForm({ ...ldapForm, url: e.target.value })}
                    placeholder="ldaps://dc01.azienda.local:636 o ldap://192.168.1.10:389"
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-semibold">Base DN (Ricerca utenti)</label>
                  <input
                    type="text"
                    value={ldapForm.baseDN}
                    onChange={(e) => setLdapForm({ ...ldapForm, baseDN: e.target.value })}
                    placeholder="DC=azienda,DC=local"
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-semibold">Dominio Default UPN (Direct Bind)</label>
                  <input
                    type="text"
                    value={ldapForm.defaultDomain}
                    onChange={(e) => setLdapForm({ ...ldapForm, defaultDomain: e.target.value })}
                    placeholder="azienda.local"
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-semibold">Bind DN (Service Account)</label>
                  <input
                    type="text"
                    value={ldapForm.bindDN}
                    onChange={(e) => setLdapForm({ ...ldapForm, bindDN: e.target.value })}
                    placeholder="CN=svc_ldap,OU=Service,DC=azienda,DC=local"
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-semibold">
                    Bind Password{' '}
                    {ldapForm.hasBindPassword && (
                      <span className="text-emerald-600 font-normal">(salvata)</span>
                    )}
                  </label>
                  <input
                    type="password"
                    value={ldapBindPassword}
                    onChange={(e) => setLdapBindPassword(e.target.value)}
                    placeholder={
                      ldapForm.hasBindPassword
                        ? '•••••••• (lascia vuoto per mantenere)'
                        : 'Password service account'
                    }
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl"
                  />
                </div>

                <div className="sm:col-span-2 space-y-1">
                  <label className="font-semibold">Filtro Ricerca Utente (RFC 4515)</label>
                  <input
                    type="text"
                    value={ldapForm.userSearchFilter}
                    onChange={(e) =>
                      setLdapForm({ ...ldapForm, userSearchFilter: e.target.value })
                    }
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl"
                  />
                </div>

                <div className="sm:col-span-2 space-y-1">
                  <label className="font-semibold">
                    Gruppo AD Utenti Autorizzati (opzionale)
                  </label>
                  <input
                    type="text"
                    value={ldapForm.allowedGroupDN}
                    onChange={(e) => setLdapForm({ ...ldapForm, allowedGroupDN: e.target.value })}
                    placeholder="CN=AI-Anonymizer-Users,OU=Groups,DC=azienda,DC=local"
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl"
                  />
                </div>

                <div className="sm:col-span-2 space-y-1">
                  <label className="font-semibold">Gruppo AD Amministratori (opzionale)</label>
                  <input
                    type="text"
                    value={ldapForm.adminGroupDN}
                    onChange={(e) => setLdapForm({ ...ldapForm, adminGroupDN: e.target.value })}
                    placeholder="CN=AI-Anonymizer-Admins,OU=Groups,DC=azienda,DC=local"
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl"
                  />
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ldapForm.autoCreateUsers}
                    onChange={(e) =>
                      setLdapForm({ ...ldapForm, autoCreateUsers: e.target.checked })
                    }
                    className="w-4 h-4 accent-indigo-600"
                  />
                  <span>Crea automaticamente l’utente locale al primo login AD (Just-in-Time)</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ldapForm.tlsRejectUnauthorized}
                    onChange={(e) =>
                      setLdapForm({ ...ldapForm, tlsRejectUnauthorized: e.target.checked })
                    }
                    className="w-4 h-4 accent-indigo-600"
                  />
                  <span>Verifica stretta certificato TLS (disattiva solo per CA self-signed)</span>
                </label>
              </div>

              <div className="flex flex-wrap gap-2 pt-2">
                <button
                  type="submit"
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl font-bold"
                >
                  Salva Configurazione LDAP
                </button>
                <button
                  type="button"
                  disabled={testingLdap}
                  onClick={() => handleTestLdap('connection')}
                  className="px-4 py-2 bg-slate-900 dark:bg-white text-white dark:text-slate-900 rounded-xl font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Test Connessione Server</span>
                </button>
              </div>
            </form>

            {/* Right Column: Live AD User Login Tester */}
            <div className="lg:col-span-5 space-y-4">
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3 shadow-xs text-xs">
                <h3 className="text-sm font-bold">Test Autenticazione Utente AD</h3>
                <p className="text-[11px] text-slate-500">
                  Verifica il login reale di un utente Active Directory, la ricerca nel Base DN e
                  l’appartenenza ai gruppi configurati.
                </p>

                <input
                  type="text"
                  value={ldapTestUsername}
                  onChange={(e) => setLdapTestUsername(e.target.value)}
                  placeholder="Username AD (es. mario.rossi)"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl"
                />
                <input
                  type="password"
                  value={ldapTestPassword}
                  onChange={(e) => setLdapTestPassword(e.target.value)}
                  placeholder="Password AD di test"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl"
                />

                <button
                  type="button"
                  disabled={testingLdap}
                  onClick={() => handleTestLdap('user')}
                  className="w-full py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl font-bold disabled:opacity-50"
                >
                  {testingLdap ? 'Test in corso...' : 'Verifica Credenziali AD'}
                </button>

                {ldapTestResult && (
                  <div
                    className={`p-3 rounded-xl border text-xs space-y-1.5 ${
                      ldapTestResult.ok
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                        : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800 text-red-800 dark:text-red-200'
                    }`}
                  >
                    <div className="font-semibold">{ldapTestResult.message}</div>
                    {ldapTestResult.details && (
                      <div
                        className={`pt-1.5 border-t text-[11px] leading-relaxed ${
                          ldapTestResult.ok
                            ? 'border-emerald-200/70 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300'
                            : 'border-red-200/70 dark:border-red-800/60 text-red-700 dark:text-red-300'
                        }`}
                      >
                        <span className="font-bold">
                          {ldapTestResult.ok ? 'Nota:' : 'Suggerimento diagnostico:'}
                        </span>{' '}
                        {ldapTestResult.details}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default function AdminPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-100 dark:bg-slate-950 flex items-center justify-center text-xs text-slate-500">
          Caricamento pannello backend...
        </div>
      }
    >
      <AdminPanelContent />
    </Suspense>
  );
}
