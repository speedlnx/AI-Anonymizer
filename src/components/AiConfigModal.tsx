'use client';

import React, { useState, useCallback, useEffect } from 'react';
import {
  X,
  Key,
  ShieldCheck,
  Eye,
  EyeOff,
  Info,
  Zap,
  ChevronDown,
  ChevronUp,
  Settings2,
  Globe,
  User as UserIcon,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react';
import { ModelMeta, SUPPORTED_MODELS } from '@/lib/ai/providers';
import { ApiKeySourcePref, PublicSettings, PublicUser } from '@/lib/client-types';

interface AiConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  provider: 'openai' | 'anthropic' | 'mock';
  onChangeProvider: (provider: 'openai' | 'anthropic' | 'mock') => void;
  model: string;
  onChangeModel: (model: string) => void;
  apiKey: string;
  onChangeApiKey: (apiKey: string) => void;
  apiKeySource: ApiKeySourcePref;
  onChangeApiKeySource: (source: ApiKeySourcePref) => void;
  customApiModel: string;
  onChangeCustomApiModel: (val: string) => void;
  currentUser: PublicUser | null;
  publicSettings: PublicSettings | null;
  onRefreshSession: () => Promise<void>;
  onModelsLoaded?: (provider: 'openai' | 'anthropic', models: ModelMeta[]) => void;
}

export function AiConfigModal({
  isOpen,
  onClose,
  provider,
  onChangeProvider,
  model,
  onChangeModel,
  apiKey,
  onChangeApiKey,
  apiKeySource,
  onChangeApiKeySource,
  customApiModel,
  onChangeCustomApiModel,
  currentUser,
  publicSettings,
  onRefreshSession,
  onModelsLoaded,
}: AiConfigModalProps) {
  const [showKey, setShowKey] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [savingKey, setSavingKey] = useState(false);
  const [keyFeedback, setKeyFeedback] = useState<string | null>(null);
  const [liveModels, setLiveModels] = useState<Partial<Record<'openai' | 'anthropic', ModelMeta[]>>>({});
  const [modelsSource, setModelsSource] = useState<Partial<Record<'openai' | 'anthropic', 'live' | 'static'>>>({});
  const [loadingModels, setLoadingModels] = useState(false);
  const [modelsNotice, setModelsNotice] = useState<string | null>(null);

  const staticModels = SUPPORTED_MODELS.filter((m) => m.provider === provider);
  const currentModels =
    provider !== 'mock' && liveModels[provider] && liveModels[provider]!.length > 0
      ? liveModels[provider]!
      : staticModels;

  const fetchLiveModels = useCallback(
    async (targetProvider: 'openai' | 'anthropic' | 'mock' = provider) => {
      if (targetProvider === 'mock') {
        setModelsNotice(null);
        return;
      }
      setLoadingModels(true);
      setModelsNotice(null);
      try {
        const res = await fetch('/api/ai-models', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            provider: targetProvider,
            apiKey: apiKey.trim() || undefined,
            apiKeySource,
          }),
        });
        const data = await res.json();
        if (Array.isArray(data.models) && data.models.length > 0) {
          setLiveModels((prev) => ({ ...prev, [targetProvider]: data.models }));
          setModelsSource((prev) => ({
            ...prev,
            [targetProvider]: data.source === 'live' ? 'live' : 'static',
          }));
          if (data.source === 'live' && onModelsLoaded) {
            onModelsLoaded(targetProvider, data.models);
          }
        }
        if (data.error) {
          setModelsNotice(data.error);
        } else if (data.warning) {
          setModelsNotice(data.warning);
        }
      } catch {
        setModelsNotice('Errore di rete durante il recupero dei modelli dal provider.');
      } finally {
        setLoadingModels(false);
      }
    },
    [provider, apiKey, apiKeySource, onModelsLoaded]
  );

  useEffect(() => {
    if (isOpen && provider !== 'mock') {
      void fetchLiveModels(provider);
    }
  }, [isOpen, provider, apiKeySource]);

  useEffect(() => {
    if (isOpen && currentModels.length > 0 && !currentModels.some((m) => m.id === model)) {
      onChangeModel(currentModels[0].id);
    }
  }, [isOpen, provider, model, currentModels, onChangeModel]);

  if (!isOpen) return null;

  const handleProviderSelect = (newProvider: 'openai' | 'anthropic' | 'mock') => {
    setKeyFeedback(null);
    setModelsNotice(null);
    onChangeProvider(newProvider);
    const available =
      newProvider !== 'mock' && liveModels[newProvider] && liveModels[newProvider]!.length > 0
        ? liveModels[newProvider]!
        : SUPPORTED_MODELS.filter((m) => m.provider === newProvider);
    if (available.length > 0) {
      onChangeModel(available[0].id);
    }
  };

  const selectedModelMeta = currentModels.find((m) => m.id === model);
  const isAdmin = currentUser?.role === 'admin';
  const canSavePersonal = Boolean(publicSettings?.allowUserApiKeys || isAdmin);

  const hasPersonalKey =
    provider === 'openai'
      ? Boolean(currentUser?.hasPersonalOpenai)
      : provider === 'anthropic'
        ? Boolean(currentUser?.hasPersonalAnthropic)
        : false;
  const personalPreview =
    provider === 'openai'
      ? currentUser?.personalOpenaiPreview
      : provider === 'anthropic'
        ? currentUser?.personalAnthropicPreview
        : '';

  const hasGlobalKey =
    provider === 'openai'
      ? Boolean(publicSettings?.hasGlobalOpenai)
      : provider === 'anthropic'
        ? Boolean(publicSettings?.hasGlobalAnthropic)
        : false;
  const globalPreview =
    provider === 'openai'
      ? publicSettings?.globalOpenaiPreview
      : provider === 'anthropic'
        ? publicSettings?.globalAnthropicPreview
        : '';

  const handleSaveKeyToServer = async (target: 'account' | 'global') => {
    if (provider === 'mock' || !apiKey.trim()) return;
    setSavingKey(true);
    setKeyFeedback(null);
    try {
      const res =
        target === 'account'
          ? await fetch('/api/account/api-keys', {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ [provider]: apiKey.trim() }),
            })
          : await fetch('/api/admin/settings', {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ globalApiKeys: { [provider]: apiKey.trim() } }),
            });

      const data = await res.json();
      if (!res.ok) {
        setKeyFeedback(data.error || 'Errore durante il salvataggio della chiave.');
        return;
      }

      localStorage.removeItem('anonymizer_ai_key');
      onChangeApiKey('');
      await onRefreshSession();
      void fetchLiveModels(provider);
      setKeyFeedback(
        target === 'account'
          ? 'Chiave salvata in modo cifrato sul tuo account!'
          : 'Chiave globale aziendale salvata in modo cifrato!'
      );
    } finally {
      setSavingKey(false);
    }
  };

  const activeModelsSource = provider !== 'mock' ? modelsSource[provider] : 'static';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
      <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-lg w-full border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 rounded-xl">
              <Zap className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Configurazione Connessione AI
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Collega ChatGPT, Claude o usa il simulatore locale di prova
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {/* Provider Selection */}
          <div className="space-y-2">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Provider AI
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => handleProviderSelect('openai')}
                className={`p-3 rounded-2xl border text-center transition-all ${
                  provider === 'openai'
                    ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/30 font-bold text-slate-900 dark:text-white shadow-xs'
                    : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400'
                }`}
              >
                <div className="text-sm">ChatGPT</div>
                <div className="text-[10px] text-slate-500">OpenAI</div>
              </button>

              <button
                type="button"
                onClick={() => handleProviderSelect('anthropic')}
                className={`p-3 rounded-2xl border text-center transition-all ${
                  provider === 'anthropic'
                    ? 'border-amber-500 bg-amber-50/50 dark:bg-amber-950/30 font-bold text-slate-900 dark:text-white shadow-xs'
                    : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400'
                }`}
              >
                <div className="text-sm">Claude</div>
                <div className="text-[10px] text-slate-500">Anthropic</div>
              </button>

              <button
                type="button"
                onClick={() => handleProviderSelect('mock')}
                className={`p-3 rounded-2xl border text-center transition-all ${
                  provider === 'mock'
                    ? 'border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/30 font-bold text-slate-900 dark:text-white shadow-xs'
                    : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400'
                }`}
              >
                <div className="text-sm">Simulatore</div>
                <div className="text-[10px] text-slate-500">Test Locale Free</div>
              </button>
            </div>
          </div>

          {/* Model Selection */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Modello Selezionato
                </label>
                {provider !== 'mock' && (
                  <span
                    className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                      activeModelsSource === 'live'
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300'
                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {activeModelsSource === 'live'
                      ? `Live da API (${currentModels.length})`
                      : 'Lista predefinita'}
                  </span>
                )}
              </div>

              {provider !== 'mock' && (
                <button
                  type="button"
                  disabled={loadingModels}
                  onClick={() => void fetchLiveModels(provider)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${loadingModels ? 'animate-spin' : ''}`} />
                  <span>{loadingModels ? 'Aggiornamento...' : 'Aggiorna modelli'}</span>
                </button>
              )}
            </div>

            {modelsNotice && (
              <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-800 dark:text-amber-300">
                {modelsNotice}
              </div>
            )}

            <div className="space-y-1.5 max-h-56 overflow-y-auto pr-0.5">
              {currentModels.map((m) => (
                <div
                  key={m.id}
                  onClick={() => onChangeModel(m.id)}
                  className={`p-3 rounded-xl border cursor-pointer transition-all ${
                    model === m.id
                      ? 'border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/20 text-slate-900 dark:text-white ring-1 ring-indigo-500/50'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-xs truncate">{m.name}</span>
                    <span className="text-[10px] text-slate-400 font-mono shrink-0">
                      Finestra: {(m.contextWindow / 1000).toFixed(0)}k tok
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                    {m.description}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* API Key (only when not mock) */}
          {provider !== 'mock' ? (
            <div className="space-y-3 bg-slate-50 dark:bg-slate-800/40 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
              {/* Server Key Status Badges */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                <div className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                  <div className="flex items-center gap-1 font-bold text-slate-700 dark:text-slate-200">
                    <UserIcon className="w-3 h-3 text-indigo-500" />
                    <span>Chiave Account</span>
                  </div>
                  <div className="mt-0.5 font-mono text-[10px]">
                    {hasPersonalKey ? (
                      <span className="text-emerald-600 dark:text-emerald-400">
                        Attiva ({personalPreview})
                      </span>
                    ) : (
                      <span className="text-slate-400">Non salvata</span>
                    )}
                  </div>
                </div>

                <div className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                  <div className="flex items-center gap-1 font-bold text-slate-700 dark:text-slate-200">
                    <Globe className="w-3 h-3 text-emerald-500" />
                    <span>Chiave Globale</span>
                  </div>
                  <div className="mt-0.5 font-mono text-[10px]">
                    {hasGlobalKey ? (
                      <span className="text-emerald-600 dark:text-emerald-400">
                        Attiva ({globalPreview})
                      </span>
                    ) : (
                      <span className="text-slate-400">Non configurata</span>
                    )}
                  </div>
                </div>
              </div>

              {/* Key Source Preference */}
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-600 dark:text-slate-400">
                  Sorgente Chiave API utilizzata:
                </label>
                <select
                  value={apiKeySource}
                  onChange={(e) => onChangeApiKeySource(e.target.value as ApiKeySourcePref)}
                  className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-200"
                >
                  <option value="auto">Automatica (Personale &gt; Globale &gt; Manuale)</option>
                  {hasGlobalKey && <option value="global">Usa sempre Chiave Globale</option>}
                  {hasPersonalKey && canSavePersonal && (
                    <option value="account">Usa sempre Chiave Personale</option>
                  )}
                  <option value="manual">Usa Chiave Manuale (solo questa sessione)</option>
                </select>
              </div>

              <div className="flex items-center justify-between pt-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Key className="w-3.5 h-3.5 text-indigo-500" />
                  <span>
                    Inserisci / Aggiorna Chiave {provider === 'openai' ? 'OpenAI' : 'Anthropic'}
                  </span>
                </label>
                <button
                  type="button"
                  onClick={() => setShowKey(!showKey)}
                  className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xs flex items-center gap-1"
                >
                  {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  <span>{showKey ? 'Nascondi' : 'Mostra'}</span>
                </button>
              </div>

              <input
                type={showKey ? 'text' : 'password'}
                placeholder={
                  hasPersonalKey || hasGlobalKey
                    ? 'Chiave già salvata sul server (scrivi solo per sostituire o usare manuale)'
                    : provider === 'openai'
                      ? 'sk-proj-...'
                      : 'sk-ant-...'
                }
                value={apiKey}
                onChange={(e) => onChangeApiKey(e.target.value)}
                className="w-full px-3.5 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900 dark:text-white"
              />

              {apiKey.trim().length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {canSavePersonal && (
                    <button
                      type="button"
                      disabled={savingKey}
                      onClick={() => handleSaveKeyToServer('account')}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-bold disabled:opacity-50"
                    >
                      Salva su Mio Account
                    </button>
                  )}
                  {isAdmin && (
                    <button
                      type="button"
                      disabled={savingKey}
                      onClick={() => handleSaveKeyToServer('global')}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold disabled:opacity-50"
                    >
                      Salva come Chiave Globale
                    </button>
                  )}
                </div>
              )}

              {keyFeedback && (
                <div className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-[11px] text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{keyFeedback}</span>
                </div>
              )}

              <div className="flex items-start gap-1.5 text-[11px] text-slate-500 pt-1">
                <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                <span>
                  <strong>Massima Privacy:</strong> Il prompt viene trasmesso al provider{' '}
                  <u>esclusivamente in forma anonimizzata</u> e le chiavi salvate sul server sono
                  cifrate con AES-256-GCM.
                </span>
              </div>
            </div>
          ) : (
            <div className="p-3 bg-indigo-50 dark:bg-indigo-950/40 rounded-xl border border-indigo-100 dark:border-indigo-900 text-xs text-indigo-800 dark:text-indigo-300 flex items-start gap-2">
              <Info className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Il simulatore locale permette di testare immediatamente l’intero ciclo:
                anonimizzazione prompt, ricezione risposta AI mock con etichette e ripristino
                automatico dei dati reali. Nessuna API key richiesta.
              </span>
            </div>
          )}

          {/* Advanced / Debug Options */}
          {provider !== 'mock' && (
            <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
              <button
                type="button"
                onClick={() => setShowAdvanced(!showAdvanced)}
                className="w-full px-4 py-2.5 bg-slate-50/70 dark:bg-slate-800/40 flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <span className="flex items-center gap-1.5">
                  <Settings2 className="w-3.5 h-3.5 text-indigo-500" />
                  Opzioni Avanzate & Routing API Modello
                </span>
                {showAdvanced ? (
                  <ChevronUp className="w-4 h-4 text-slate-400" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-400" />
                )}
              </button>

              {showAdvanced && (
                <div className="p-4 space-y-3 bg-white dark:bg-slate-900 text-xs">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 block mb-1">
                      Identificativo API inviato al provider (override facoltativo):
                    </label>
                    <input
                      type="text"
                      value={customApiModel}
                      onChange={(e) => onChangeCustomApiModel(e.target.value)}
                      placeholder={selectedModelMeta?.apiModelId || 'ID API standard...'}
                      className="w-full px-3 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
                    />
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                      Di default invia:{' '}
                      <code className="text-indigo-600 dark:text-indigo-400 font-mono">
                        {customApiModel || selectedModelMeta?.apiModelId || 'automatico'}
                      </code>
                    </p>
                  </div>

                  {currentModels.length > 0 && (
                    <div className="space-y-1.5">
                      <span className="text-[11px] font-medium text-slate-500">
                        Imposta rapidamente un ID API rilevato:
                      </span>
                      <div className="grid grid-cols-2 gap-1.5 max-h-36 overflow-y-auto">
                        {currentModels.slice(0, 8).map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => onChangeCustomApiModel(preset.apiModelId)}
                            className={`p-2 text-left rounded-lg border transition-all text-[11px] ${
                              (customApiModel || selectedModelMeta?.apiModelId) === preset.apiModelId
                                ? 'border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/30 text-indigo-950 dark:text-indigo-200 font-bold'
                                : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            <div className="font-mono text-[10px] truncate">{preset.apiModelId}</div>
                            <div className="text-[9px] text-slate-400 truncate">{preset.name}</div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {customApiModel && (
                    <button
                      type="button"
                      onClick={() => onChangeCustomApiModel('')}
                      className="text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline"
                    >
                      Ripristina identificativo automatico
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold transition-colors shadow-xs"
          >
            Salva & Continua
          </button>
        </div>
      </div>
    </div>
  );
}
