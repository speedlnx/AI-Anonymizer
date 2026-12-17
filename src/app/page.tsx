'use client';

import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Header } from '@/components/Header';
import { StatsPanel } from '@/components/StatsPanel';
import { DualEditor } from '@/components/DualEditor';
import { EntityInspector } from '@/components/EntityInspector';
import { AiResponseViewer } from '@/components/AiResponseViewer';
import { CustomEntitiesModal } from '@/components/CustomEntitiesModal';
import { CategoryFilterModal } from '@/components/CategoryFilterModal';
import { AiConfigModal } from '@/components/AiConfigModal';
import { PrivacyModal } from '@/components/PrivacyModal';
import { AnonymizerEngine } from '@/lib/anonymizer/engine';
import { ENTITY_CATEGORIES } from '@/lib/anonymizer/categories';
import {
  EntityMapping,
  EntityType,
  CustomRule,
  ChatTurn,
  TokenUsageStats,
  DeanonymizationResult,
} from '@/lib/anonymizer/types';
import { SamplePrompt } from '@/lib/anonymizer/samples';
import { getModelMeta, estimateTokenCount, ModelMeta, SUPPORTED_MODELS } from '@/lib/ai/providers';
import { copyToClipboard } from '@/lib/clipboard';
import { ApiKeySourcePref, PublicSettings, PublicUser } from '@/lib/client-types';
import {
  AlertTriangle,
  CheckCircle2,
  Bug,
  ChevronDown,
  ChevronUp,
  Copy,
  Check,
  Settings2,
  Filter,
} from 'lucide-react';

export default function Home() {
  const router = useRouter();

  // Auth & Server Settings state
  const [authLoading, setAuthLoading] = useState(true);
  const [currentUser, setCurrentUser] = useState<PublicUser | null>(null);
  const [publicSettings, setPublicSettings] = useState<PublicSettings | null>(null);
  const [userExcludedCategories, setUserExcludedCategories] = useState<EntityType[]>([]);

  // State for prompt texts
  const [originalText, setOriginalText] = useState('');
  const [anonymizedText, setAnonymizedText] = useState('');
  const [mappings, setMappings] = useState<EntityMapping[]>([]);
  const [customRules, setCustomRules] = useState<CustomRule[]>([]);

  // Modals state
  const [isCustomModalOpen, setIsCustomModalOpen] = useState(false);
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [isAiConfigOpen, setIsAiConfigOpen] = useState(false);
  const [isPrivacyModalOpen, setIsPrivacyModalOpen] = useState(false);

  // AI Configuration state
  const [aiProvider, setAiProvider] = useState<'openai' | 'anthropic' | 'mock'>('mock');
  const [aiModel, setAiModel] = useState<string>('mock-ai-assistant');
  const [customApiModel, setCustomApiModel] = useState<string>('');
  const [aiApiKey, setAiApiKey] = useState<string>('');
  const [apiKeySource, setApiKeySource] = useState<ApiKeySourcePref>('auto');
  const [liveModelsCatalog, setLiveModelsCatalog] = useState<Record<string, ModelMeta>>({});

  const resolveModelMeta = useCallback(
    (modelId: string): ModelMeta => liveModelsCatalog[modelId] || getModelMeta(modelId),
    [liveModelsCatalog]
  );

  const handleModelsLoaded = useCallback(
    (_provider: 'openai' | 'anthropic', models: ModelMeta[]) => {
      setLiveModelsCatalog((prev) => {
        const next = { ...prev };
        for (const m of models) {
          next[m.id] = m;
        }
        return next;
      });
    },
    []
  );

  // AI execution state
  const [isSendingAi, setIsSendingAi] = useState(false);
  const [rawAiResponse, setRawAiResponse] = useState<string>('');
  const [deanonymizedResult, setDeanonymizedResult] = useState<DeanonymizationResult | null>(null);
  const [conversationTurns, setConversationTurns] = useState<ChatTurn[]>([]);
  const [aiLatencyMs, setAiLatencyMs] = useState<number | undefined>(undefined);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [debugInfo, setDebugInfo] = useState<Record<string, unknown> | null>(null);
  const [showDebug, setShowDebug] = useState(false);
  const [copiedDebug, setCopiedDebug] = useState(false);
  const [securityNotification, setSecurityNotification] = useState<string | null>(null);

  // Always-visible Token usage stats
  const [tokenStats, setTokenStats] = useState<TokenUsageStats>(() => {
    const meta = getModelMeta('mock-ai-assistant');
    return {
      provider: 'mock',
      model: 'Simulatore Locale (Test Gratuito)',
      lastPromptTokens: 0,
      lastCompletionTokens: 0,
      lastTotalTokens: 0,
      sessionPromptTokens: 0,
      sessionCompletionTokens: 0,
      sessionTotalTokens: 0,
      contextWindow: meta.contextWindow,
      tokensRemaining: meta.contextWindow,
      requestCount: 0,
      lastRequestTimestamp: null,
      estimatedCostUsd: 0,
    };
  });

  // Track if text is currently being edited to avoid loop feedback
  const isInternalUpdate = useRef(false);
  const responseSectionRef = useRef<HTMLDivElement | null>(null);

  const effectiveExcludedCategories = userExcludedCategories;

  const fetchSessionAndSettings = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/me');
      if (res.status === 401) {
        router.replace('/login');
        return;
      }
      if (res.ok) {
        const data = await res.json();
        setCurrentUser(data.user);
        setPublicSettings(data.settings);
        setUserExcludedCategories(
          Array.isArray(data.user?.excludedCategories) ? data.user.excludedCategories : []
        );
        setCustomRules(
          Array.isArray(data.user?.customRules) ? data.user.customRules : []
        );
      }
    } catch (err) {
      console.warn('Could not load session', err);
    } finally {
      setAuthLoading(false);
    }
  }, [router]);

  // Load saved preferences from localStorage & verify session on initial mount
  useEffect(() => {
    fetchSessionAndSettings();
    try {
      const savedProvider = localStorage.getItem('anonymizer_ai_provider');
      const savedModel = localStorage.getItem('anonymizer_ai_model');
      const savedCustomApiModel = localStorage.getItem('anonymizer_custom_api_model');
      const savedApiKeySource = localStorage.getItem('anonymizer_api_key_source');
      // Remove legacy plaintext API key & shared custom rules from localStorage (now per-user on server)
      localStorage.removeItem('anonymizer_ai_key');
      localStorage.removeItem('anonymizer_custom_rules');

      const targetProvider: 'openai' | 'anthropic' | 'mock' =
        savedProvider && ['openai', 'anthropic', 'mock'].includes(savedProvider)
          ? (savedProvider as 'openai' | 'anthropic' | 'mock')
          : 'mock';
      setAiProvider(targetProvider);

      const availableForProvider = SUPPORTED_MODELS.filter((m) => m.provider === targetProvider);
      const isModelCompatible =
        Boolean(savedModel) &&
        ((targetProvider === 'mock' && savedModel === 'mock-ai-assistant') ||
          (targetProvider === 'anthropic' && savedModel!.toLowerCase().includes('claude')) ||
          (targetProvider === 'openai' &&
            savedModel !== 'mock-ai-assistant' &&
            !savedModel!.toLowerCase().includes('claude')));

      if (isModelCompatible && savedModel) {
        setAiModel(savedModel);
      } else if (availableForProvider.length > 0) {
        setAiModel(availableForProvider[0].id);
      }

      if (savedCustomApiModel) setCustomApiModel(savedCustomApiModel);
      if (
        savedApiKeySource &&
        ['auto', 'account', 'global', 'manual'].includes(savedApiKeySource)
      ) {
        setApiKeySource(savedApiKeySource as ApiKeySourcePref);
      }
    } catch (e) {
      console.warn('Could not read from localStorage', e);
    }
  }, [fetchSessionAndSettings]);

  // Save non-secret UI preferences when changed
  useEffect(() => {
    try {
      localStorage.setItem('anonymizer_ai_provider', aiProvider);
      localStorage.setItem('anonymizer_ai_model', aiModel);
      localStorage.setItem('anonymizer_api_key_source', apiKeySource);
      if (customApiModel) localStorage.setItem('anonymizer_custom_api_model', customApiModel);
      else localStorage.removeItem('anonymizer_custom_api_model');
    } catch (e) {
      console.warn('Could not write to localStorage', e);
    }
  }, [aiProvider, aiModel, apiKeySource, customApiModel]);

  // Keep tokenStats updated with current model metadata
  useEffect(() => {
    const meta = resolveModelMeta(aiModel);
    setTokenStats((prev) => {
      const remaining = Math.max(0, meta.contextWindow - prev.sessionTotalTokens);
      return {
        ...prev,
        provider: meta.provider,
        model: meta.name,
        contextWindow: meta.contextWindow,
        tokensRemaining: remaining,
      };
    });
  }, [aiModel, aiProvider, resolveModelMeta]);

  // Core anonymization handler
  const handlePerformAnonymization = useCallback(
    (
      textToProcess: string,
      rulesToUse: CustomRule[] = customRules,
      excludedToUse: EntityType[] = effectiveExcludedCategories
    ) => {
      if (!textToProcess.trim()) {
        setAnonymizedText('');
        setMappings([]);
        return;
      }

      const result = AnonymizerEngine.anonymize(
        textToProcess,
        rulesToUse,
        mappings,
        excludedToUse
      );
      isInternalUpdate.current = true;
      setAnonymizedText(result.anonymizedText);
      setMappings(result.mappings);
      setTimeout(() => {
        isInternalUpdate.current = false;
      }, 50);
    },
    [customRules, mappings, effectiveExcludedCategories]
  );

  // Reload prompt from History if requested via sessionStorage, and re-run on category change
  useEffect(() => {
    if (authLoading) return;
    try {
      const promptFromHistory = sessionStorage.getItem('ai_anonymizer_load_prompt');
      if (promptFromHistory) {
        sessionStorage.removeItem('ai_anonymizer_load_prompt');
        setOriginalText(promptFromHistory);
        const result = AnonymizerEngine.anonymize(
          promptFromHistory,
          customRules,
          [],
          effectiveExcludedCategories
        );
        setAnonymizedText(result.anonymizedText);
        setMappings(result.mappings);
        return;
      }
    } catch {
      // ignore sessionStorage access errors
    }

    if (originalText.trim()) {
      const result = AnonymizerEngine.anonymize(
        originalText,
        customRules,
        mappings,
        effectiveExcludedCategories
      );
      isInternalUpdate.current = true;
      setAnonymizedText(result.anonymizedText);
      setMappings(result.mappings);
      setTimeout(() => {
        isInternalUpdate.current = false;
      }, 50);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, effectiveExcludedCategories]);

  // When original text changes in left box
  const handleOriginalChange = (newText: string) => {
    setOriginalText(newText);
    setErrorMessage(null);
    handlePerformAnonymization(newText);
  };

  // When anonymized text is edited directly in right box (Reverse Deanonymization)
  const handleAnonymizedChange = (newAnonymized: string) => {
    setAnonymizedText(newAnonymized);
    if (isInternalUpdate.current) return;

    // Perform de-anonymization back to original
    const restored = AnonymizerEngine.deanonymize(newAnonymized, mappings);
    isInternalUpdate.current = true;
    setOriginalText(restored.restoredText);
    setTimeout(() => {
      isInternalUpdate.current = false;
    }, 50);
  };

  // Explicit reverse restitution button
  const handleRestoreOriginalFromAnonymized = () => {
    if (!anonymizedText) return;
    const restored = AnonymizerEngine.deanonymize(anonymizedText, mappings);
    setOriginalText(restored.restoredText);
    setSecurityNotification(`Riconversione inversa eseguita: ${restored.restorationsCount} etichette ripristinate con successo.`);
    setTimeout(() => setSecurityNotification(null), 3000);
  };

  // Toggle individual mapping
  const handleToggleMapping = (id: string) => {
    const updated = mappings.map((m) => (m.id === id ? { ...m, enabled: !m.enabled } : m));

    // Recompute anonymized text with updated enabled mappings
    const result = AnonymizerEngine.anonymize(
      originalText,
      customRules,
      updated,
      effectiveExcludedCategories
    );
    isInternalUpdate.current = true;
    setMappings(result.mappings);
    setAnonymizedText(result.anonymizedText);
    setTimeout(() => {
      isInternalUpdate.current = false;
    }, 50);
  };

  // Persist per-user exclusions & custom rules to server account
  const persistAccountPreferences = async (updates: {
    excludedCategories?: EntityType[];
    customRules?: CustomRule[];
  }) => {
    try {
      const res = await fetch('/api/account', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMessage(data.error || 'Impossibile salvare le preferenze utente.');
        return;
      }
      if (data.user) {
        setCurrentUser(data.user);
      }
    } catch {
      setErrorMessage('Errore di rete durante il salvataggio delle preferenze utente.');
    }
  };

  // Save per-user category exclusions
  const handleSaveUserExclusions = async (nextExcluded: EntityType[]) => {
    setUserExcludedCategories(nextExcluded);
    if (originalText.trim()) {
      handlePerformAnonymization(originalText, customRules, nextExcluded);
    }
    await persistAccountPreferences({ excludedCategories: nextExcluded });
  };

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.replace('/login');
  };

  // Add custom rule (with duplicate protection + per-user persistence)
  const handleAddCustomRule = (newRule: Omit<CustomRule, 'id'>) => {
    const isDuplicate = customRules.some((r) => {
      if (r.isRegex !== newRule.isRegex) return false;
      if (newRule.caseSensitive || r.caseSensitive) return r.text === newRule.text;
      return r.text.toLowerCase() === newRule.text.toLowerCase();
    });
    if (isDuplicate) return;

    const rule: CustomRule = {
      ...newRule,
      id: `custom_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    };
    const updatedRules = [...customRules, rule];
    setCustomRules(updatedRules);
    handlePerformAnonymization(originalText, updatedRules);
    void persistAccountPreferences({ customRules: updatedRules });
  };

  // Remove custom rule (per-user persistence)
  const handleRemoveCustomRule = (id: string) => {
    const updatedRules = customRules.filter((r) => r.id !== id);
    setCustomRules(updatedRules);
    handlePerformAnonymization(originalText, updatedRules);
    void persistAccountPreferences({ customRules: updatedRules });
  };

  // Sample prompt selection
  const handleSelectSample = (sample: SamplePrompt) => {
    setOriginalText(sample.prompt);

    // Merge custom rules if any
    let updatedRules = [...customRules];
    let rulesChanged = false;
    if (sample.customRules) {
      for (const cr of sample.customRules) {
        if (!updatedRules.some((r) => r.text.toLowerCase() === cr.text.toLowerCase())) {
          updatedRules.push({
            id: `sample_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
            text: cr.text,
            isRegex: false,
            caseSensitive: false,
            categoryLabel: cr.categoryLabel,
          });
          rulesChanged = true;
        }
      }
      if (rulesChanged) {
        setCustomRules(updatedRules);
        void persistAccountPreferences({ customRules: updatedRules });
      }
    }

    handlePerformAnonymization(sample.prompt, updatedRules);
  };

  // Reset Session Stats
  const handleResetSessionStats = () => {
    const meta = getModelMeta(aiModel);
    setTokenStats((prev) => ({
      ...prev,
      lastPromptTokens: 0,
      lastCompletionTokens: 0,
      lastTotalTokens: 0,
      sessionPromptTokens: 0,
      sessionCompletionTokens: 0,
      sessionTotalTokens: 0,
      tokensRemaining: meta.contextWindow,
      requestCount: 0,
      lastRequestTimestamp: null,
      estimatedCostUsd: 0,
    }));
  };

  const hasEffectiveApiKey = useMemo(() => {
    if (aiProvider === 'mock') return true;
    if (apiKeySource === 'manual') return Boolean(aiApiKey.trim());
    if (apiKeySource === 'account') {
      return aiProvider === 'openai'
        ? Boolean(currentUser?.hasPersonalOpenai)
        : Boolean(currentUser?.hasPersonalAnthropic);
    }
    if (apiKeySource === 'global') {
      return aiProvider === 'openai'
        ? Boolean(publicSettings?.hasGlobalOpenai)
        : Boolean(publicSettings?.hasGlobalAnthropic);
    }
    // auto
    const hasPersonal =
      aiProvider === 'openai'
        ? Boolean(currentUser?.hasPersonalOpenai)
        : Boolean(currentUser?.hasPersonalAnthropic);
    const hasGlobal =
      aiProvider === 'openai'
        ? Boolean(publicSettings?.hasGlobalOpenai)
        : Boolean(publicSettings?.hasGlobalAnthropic);
    return hasPersonal || hasGlobal || Boolean(aiApiKey.trim());
  }, [aiProvider, apiKeySource, aiApiKey, currentUser, publicSettings]);

  // Shared AI turn execution (supports initial prompt & multi-turn follow-ups)
  const executeAiTurn = async (params: {
    userOriginal: string;
    userAnonymized: string;
    priorTurns: ChatTurn[];
    activeMappings: EntityMapping[];
  }) => {
    const { userOriginal, userAnonymized, priorTurns, activeMappings } = params;

    if (aiProvider !== 'mock' && !hasEffectiveApiKey) {
      setIsAiConfigOpen(true);
      setErrorMessage(
        `Nessuna chiave API configurata per ${aiProvider === 'openai' ? 'OpenAI' : 'Anthropic Claude'} (né personale, né globale, né manuale).`
      );
      return;
    }

    // --- ZERO-LEAK CLIENT PRE-FLIGHT VERIFICATION ---
    const audit = AnonymizerEngine.auditForDataLeak(userAnonymized, activeMappings);
    if (!audit.safe) {
      setErrorMessage(
        `BLOCCO DI SICUREZZA ZERO-LEAK: Rilevati dati originali in chiaro nel testo anonimizzato (${audit.leakedValues.join(
          ', '
        )}). L'invio all'AI è stato bloccato.`
      );
      return;
    }

    const userTurn: ChatTurn = {
      id: `turn_u_${Date.now()}`,
      role: 'user',
      originalText: userOriginal,
      anonymizedText: userAnonymized,
      timestamp: Date.now(),
    };
    const baseTurns = [...priorTurns, userTurn];
    const apiMessages = baseTurns.map((t) => ({
      role: t.role,
      content: t.anonymizedText,
    }));

    setConversationTurns(baseTurns);
    setIsSendingAi(true);
    setErrorMessage(null);
    setDebugInfo(null);
    setShowDebug(false);
    const startTime = Date.now();

    try {
      const forbiddenSecrets = activeMappings
        .filter((m) => m.enabled)
        .map((m) => m.originalValue);

      const res = await fetch('/api/ai-chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          prompt: userAnonymized,
          messages: apiMessages,
          systemPrompt:
            'Sei un assistente AI professionale e accurato. Rispondi in italiano mantenendo inalterati i codici e le etichette segnaposto (come [CODICE_FISCALE_X], [IBAN_X], [EMAIL_X], ecc.) esattamente nella forma in cui ti sono stati forniti.',
          provider: aiProvider,
          model: aiModel,
          customApiModel: customApiModel || undefined,
          apiKey: aiApiKey.trim() || undefined,
          apiKeySource,
          forbiddenSecrets,
          stream: aiProvider !== 'mock',
        }),
      });

      const contentType = res.headers.get('content-type') || '';
      const assistantTurnId = `turn_a_${Date.now()}`;
      let data: {
        content?: string;
        usage?: {
          promptTokens?: number;
          completionTokens?: number;
          totalTokens?: number;
          cachedTokens?: number;
          cacheReadInputTokens?: number;
        };
        model?: string;
        truncated?: boolean;
        error?: string;
        debug?: Record<string, unknown>;
      } = {};

      if (res.ok && contentType.includes('application/x-ndjson') && res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let streamedText = '';
        let scrolled = false;
        let streamError: { error: string; debug?: Record<string, unknown> } | null = null;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed) continue;
            try {
              const evt = JSON.parse(trimmed) as {
                type?: string;
                text?: string;
                content?: string;
                usage?: typeof data.usage;
                model?: string;
                truncated?: boolean;
                error?: string;
                debug?: Record<string, unknown>;
              };

              if (evt.type === 'delta' && typeof evt.text === 'string') {
                streamedText += evt.text;
                const liveRestored = AnonymizerEngine.deanonymize(streamedText, activeMappings);
                setRawAiResponse(streamedText);
                setDeanonymizedResult(liveRestored);
                setConversationTurns([
                  ...baseTurns,
                  {
                    id: assistantTurnId,
                    role: 'assistant',
                    originalText: liveRestored.restoredText,
                    anonymizedText: streamedText,
                    deanonymizedResult: liveRestored,
                    model: resolveModelMeta(aiModel).name,
                    timestamp: Date.now(),
                  },
                ]);
                if (!scrolled) {
                  scrolled = true;
                  setTimeout(() => {
                    responseSectionRef.current?.scrollIntoView({
                      behavior: 'smooth',
                      block: 'nearest',
                    });
                  }, 50);
                }
              } else if (evt.type === 'done') {
                data = {
                  content: typeof evt.content === 'string' ? evt.content : streamedText,
                  usage: evt.usage,
                  model: evt.model,
                  truncated: evt.truncated,
                };
              } else if (evt.type === 'error') {
                streamError = {
                  error: evt.error || 'Errore durante lo streaming AI.',
                  debug: evt.debug,
                };
              }
            } catch {
              // ignore malformed stream line
            }
          }
        }

        const latency = Date.now() - startTime;
        setAiLatencyMs(latency);

        if (streamError) {
          setErrorMessage(streamError.error);
          if (streamError.debug) setDebugInfo(streamError.debug);
          return;
        }
        if (!data.content && streamedText) {
          data.content = streamedText;
        }
      } else {
        const rawText = await res.text().catch(() => '');
        try {
          data = rawText ? JSON.parse(rawText) : {};
        } catch {
          const latency = Date.now() - startTime;
          setAiLatencyMs(latency);
          setErrorMessage(`Errore server HTTP ${res.status} (${res.statusText || 'risposta non JSON'})`);
          setDebugInfo({
            httpStatus: res.status,
            statusText: res.statusText,
            rawPreview: rawText.slice(0, 600),
          });
          return;
        }

        const latency = Date.now() - startTime;
        setAiLatencyMs(latency);

        if (!res.ok) {
          setErrorMessage(data.error || `Errore richiesta AI (${res.status})`);
          if (data.debug) {
            setDebugInfo(data.debug);
          } else {
            setDebugInfo({
              httpStatus: res.status,
              statusText: res.statusText,
              rawError: data,
            });
          }
          return;
        }
      }

      const latency = Date.now() - startTime;
      setAiLatencyMs(latency);

      const receivedContent = typeof data.content === 'string' ? data.content : '';
      if (!receivedContent.trim()) {
        setErrorMessage('Il provider AI ha restituito una risposta vuota (nessun testo da visualizzare).');
        setDebugInfo(
          data.debug || {
            provider: aiProvider,
            model: aiModel,
            latencyMs: latency,
            rawResponse: data,
          }
        );
        return;
      }

      const restored = AnonymizerEngine.deanonymize(receivedContent, activeMappings);
      setRawAiResponse(receivedContent);
      setDeanonymizedResult(restored);
      setConversationTurns([
        ...baseTurns,
        {
          id: assistantTurnId,
          role: 'assistant',
          originalText: restored.restoredText,
          anonymizedText: receivedContent,
          deanonymizedResult: restored,
          model: data.model || resolveModelMeta(aiModel).name,
          latencyMs: latency,
          timestamp: Date.now(),
        },
      ]);

      setTimeout(() => {
        responseSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 80);

      // Update Token Usage Statistics
      const meta = resolveModelMeta(aiModel);
      const promptToks = data.usage?.promptTokens || estimateTokenCount(userAnonymized);
      const completionToks = data.usage?.completionTokens || estimateTokenCount(receivedContent);
      const totalToks = data.usage?.totalTokens || promptToks + completionToks;
      const cachedToks = data.usage?.cachedTokens || data.usage?.cacheReadInputTokens || 0;

      const nonCachedPromptToks = Math.max(0, promptToks - cachedToks);
      const callCost =
        (nonCachedPromptToks / 1000) * meta.costPer1kPromptUsd +
        (cachedToks / 1000) * (meta.costPer1kPromptUsd * 0.1) +
        (completionToks / 1000) * meta.costPer1kCompletionUsd;

      setTokenStats((prev) => {
        const newSessionPrompt = prev.sessionPromptTokens + promptToks;
        const newSessionComp = prev.sessionCompletionTokens + completionToks;
        const newSessionTotal = prev.sessionTotalTokens + totalToks;
        const newSessionCached = (prev.sessionCachedTokens || 0) + cachedToks;
        const remaining = Math.max(0, meta.contextWindow - newSessionTotal);

        return {
          ...prev,
          lastPromptTokens: promptToks,
          lastCompletionTokens: completionToks,
          lastTotalTokens: totalToks,
          sessionPromptTokens: newSessionPrompt,
          sessionCompletionTokens: newSessionComp,
          sessionTotalTokens: newSessionTotal,
          contextWindow: meta.contextWindow,
          tokensRemaining: remaining,
          requestCount: prev.requestCount + 1,
          lastRequestTimestamp: Date.now(),
          estimatedCostUsd: prev.estimatedCostUsd + callCost,
          cachedTokens: cachedToks,
          sessionCachedTokens: newSessionCached,
        };
      });

      const cacheSavingsMsg = cachedToks > 0 ? ` (⚡ ${cachedToks} token da Prompt Cache - sconto 90%)` : '';
      if (data.truncated) {
        setErrorMessage(
          'Attenzione: la risposta del modello ha raggiunto il limite massimo di token in uscita (max_tokens) ed è stata troncata.'
        );
      }
      const historyEligible =
        Boolean(currentUser?.historyEnabled) &&
        Boolean(publicSettings?.allowUserHistory || currentUser?.role === 'admin');

      if (historyEligible) {
        fetch('/api/history', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            provider: aiProvider,
            model: data.model || meta.name || aiModel,
            originalPrompt: userOriginal,
            anonymizedPrompt: userAnonymized,
            rawAiResponse: receivedContent,
            restoredAiResponse: restored.restoredText,
            mappingsCount: activeMappings.filter((m) => m.enabled).length,
            tokensUsed: {
              promptTokens: promptToks,
              completionTokens: completionToks,
              totalTokens: totalToks,
              cachedTokens: cachedToks,
            },
          }),
        }).catch((histErr) => console.warn('Salvataggio cronologia fallito:', histErr));
      }

      setSecurityNotification(
        `Risposta AI ricevuta in ${latency}ms${cacheSavingsMsg}! ${restored.restorationsCount} etichette ripristinate automaticamente.${historyEligible ? ' Salvata in cronologia.' : ''}`
      );
    } catch (err: unknown) {
      console.error('Send to AI error:', err);
      const msg = err instanceof Error ? err.message : 'Errore sconosciuto durante la chiamata AI.';
      setErrorMessage(msg);
      setDebugInfo({ exception: msg });
    } finally {
      setIsSendingAi(false);
    }
  };

  // SEND INITIAL PROMPT TO AI
  const handleSendToAi = async () => {
    setErrorMessage(null);
    setSecurityNotification(null);

    if (!anonymizedText || anonymizedText.trim() === '') {
      setErrorMessage('Nessun prompt anonimizzato da inviare.');
      return;
    }

    await executeAiTurn({
      userOriginal: originalText,
      userAnonymized: anonymizedText,
      priorTurns: [],
      activeMappings: mappings,
    });
  };

  // SEND FOLLOW-UP MESSAGE IN THE SAME CONVERSATION
  const handleSendFollowUp = async (followUpOriginal: string) => {
    setErrorMessage(null);
    setSecurityNotification(null);

    const anonResult = AnonymizerEngine.anonymize(
      followUpOriginal,
      customRules,
      mappings,
      effectiveExcludedCategories
    );
    setMappings(anonResult.mappings);

    await executeAiTurn({
      userOriginal: followUpOriginal,
      userAnonymized: anonResult.anonymizedText,
      priorTurns: conversationTurns,
      activeMappings: anonResult.mappings,
    });
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-slate-100/70 dark:bg-slate-950 flex items-center justify-center text-sm text-slate-500">
        Verifica sessione in corso...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100/70 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col font-sans">
      {/* Top Navigation & Controls */}
      <Header
        onSelectSample={handleSelectSample}
        onOpenCustomRules={() => setIsCustomModalOpen(true)}
        onOpenCategoryFilters={() => setIsCategoryModalOpen(true)}
        onOpenAiConfig={() => setIsAiConfigOpen(true)}
        onOpenPrivacyInfo={() => setIsPrivacyModalOpen(true)}
        onLogout={handleLogout}
        hasApiKey={hasEffectiveApiKey}
        activeModelName={getModelMeta(aiModel).name}
        excludedCategoriesCount={effectiveExcludedCategories.length}
        currentUser={currentUser}
      />

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-5 space-y-5">
        {currentUser?.mustChangePassword && (
          <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong>Sicurezza primo accesso:</strong> stai usando la password iniziale
              predefinita. Aggiornala dal tuo account.
            </span>
            <Link
              href="/admin?tab=account"
              className="px-3 py-1 rounded-lg bg-amber-600 text-white font-bold hover:bg-amber-500"
            >
              Cambia Password
            </Link>
          </div>
        )}

        {effectiveExcludedCategories.length > 0 && (
          <div className="p-3 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/80 text-amber-900 dark:text-amber-200 text-xs flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <Filter className="w-4 h-4 text-amber-600 shrink-0" />
              <span className="font-semibold">Categorie escluse dall’anonimizzazione:</span>
              {effectiveExcludedCategories.map((t) => {
                const label = ENTITY_CATEGORIES.find((c) => c.type === t)?.label || t;
                return (
                  <span
                    key={t}
                    className="px-2 py-0.5 rounded-full bg-amber-200/80 dark:bg-amber-900/70 text-[11px] font-bold"
                  >
                    {label}
                  </span>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => setIsCategoryModalOpen(true)}
              className="text-xs font-bold underline hover:opacity-80"
            >
              Modifica Categorie
            </button>
          </div>
        )}
        {/* ALWAYS VISIBLE STATS BOX (Required by user) */}
        <StatsPanel
          stats={tokenStats}
          onResetSessionStats={handleResetSessionStats}
          onConfigureAi={() => setIsAiConfigOpen(true)}
          isSending={isSendingAi}
        />

        {/* Notifications & Security Alerts */}
        {errorMessage && (
          <div className="p-4 rounded-2xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-red-800 dark:text-red-200 text-xs shadow-xs space-y-3 animate-in fade-in duration-200">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                <div>
                  <strong className="font-bold">Attenzione: </strong>
                  <span>{errorMessage}</span>
                </div>
              </div>

              {debugInfo && (
                <button
                  type="button"
                  onClick={() => setShowDebug(!showDebug)}
                  className="flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg bg-red-100 hover:bg-red-200 dark:bg-red-900/60 dark:hover:bg-red-900 text-red-900 dark:text-red-100 transition-colors shrink-0"
                >
                  <Bug className="w-3.5 h-3.5" />
                  <span>{showDebug ? 'Nascondi Debug' : 'Mostra Debug'}</span>
                  {showDebug ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>
              )}
            </div>

            {/* Collapsible Debug Panel */}
            {debugInfo && showDebug && (
              <div className="bg-red-100/70 dark:bg-red-950/80 rounded-xl p-3 border border-red-200/80 dark:border-red-800/80 space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[11px] uppercase tracking-wider text-red-900 dark:text-red-300 flex items-center gap-1.5">
                    <Bug className="w-3.5 h-3.5" />
                    Dettagli Tecnici & Risposta API Provider
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!debugInfo) return;
                      const ok = await copyToClipboard(JSON.stringify(debugInfo, null, 2));
                      if (ok) {
                        setCopiedDebug(true);
                        setTimeout(() => setCopiedDebug(false), 2000);
                      }
                    }}
                    className="flex items-center gap-1 text-[11px] font-medium text-red-700 dark:text-red-300 hover:underline"
                  >
                    {copiedDebug ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedDebug ? 'Copiato!' : 'Copia Dati Debug'}</span>
                  </button>
                </div>

                {typeof debugInfo.hint === 'string' && (
                  <div className="p-2.5 rounded-lg bg-white/70 dark:bg-slate-900/70 border border-red-200 dark:border-red-900/50 text-[11px] leading-relaxed text-red-950 dark:text-red-200">
                    💡 <strong>Suggerimento:</strong> {debugInfo.hint}
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px] font-mono">
                  {Boolean(debugInfo.httpStatus) && (
                    <div className="p-1.5 bg-white/60 dark:bg-slate-900/60 rounded border border-red-200/50 dark:border-red-900/40">
                      <span className="text-slate-500 block text-[9px] uppercase">HTTP Status</span>
                      <span className="font-bold">
                        {String(debugInfo.httpStatus)} {String(debugInfo.statusText || '')}
                      </span>
                    </div>
                  )}
                  {Boolean(debugInfo.apiModelAttempted) && (
                    <div className="p-1.5 bg-white/60 dark:bg-slate-900/60 rounded border border-red-200/50 dark:border-red-900/40">
                      <span className="text-slate-500 block text-[9px] uppercase">Modello Tentato</span>
                      <span className="font-bold">{String(debugInfo.apiModelAttempted)}</span>
                    </div>
                  )}
                  {Boolean(debugInfo.provider) && (
                    <div className="p-1.5 bg-white/60 dark:bg-slate-900/60 rounded border border-red-200/50 dark:border-red-900/40">
                      <span className="text-slate-500 block text-[9px] uppercase">Provider</span>
                      <span className="font-bold uppercase">{String(debugInfo.provider)}</span>
                    </div>
                  )}
                </div>

                <div>
                  <span className="text-[10px] text-slate-500 uppercase font-mono block mb-1">
                    Payload Risposta Grezza dal Server:
                  </span>
                  <pre className="p-2.5 rounded-lg bg-slate-900 text-slate-100 font-mono text-[10px] overflow-x-auto max-h-48 leading-snug">
                    {JSON.stringify(debugInfo.rawError || debugInfo, null, 2)}
                  </pre>
                </div>

                <div className="pt-1 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setIsAiConfigOpen(true)}
                    className="flex items-center gap-1 px-3 py-1 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors"
                  >
                    <Settings2 className="w-3.5 h-3.5" />
                    <span>Apri Configurazione Modello</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {securityNotification && (
          <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 flex items-center gap-2.5 text-xs shadow-xs animate-in fade-in duration-200">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>{securityNotification}</span>
          </div>
        )}

        {/* SIDE-BY-SIDE DUAL TEXTBOXES (Required by user) */}
        <DualEditor
          originalText={originalText}
          onChangeOriginal={handleOriginalChange}
          anonymizedText={anonymizedText}
          onChangeAnonymized={handleAnonymizedChange}
          mappings={mappings}
          onAnonymizeNow={() => handlePerformAnonymization(originalText)}
          onSendToAi={handleSendToAi}
          isSendingAi={isSendingAi}
          onRestoreOriginal={handleRestoreOriginalFromAnonymized}
        />

        {/* AI RESPONSE SECTION WITH AUTOMATIC RESTITUTION & FOLLOW-UP */}
        <div ref={responseSectionRef}>
          {(rawAiResponse || conversationTurns.length > 0) && (
            <AiResponseViewer
              rawResponse={rawAiResponse}
              deanonymizedResult={deanonymizedResult}
              turns={conversationTurns}
              isSending={isSendingAi}
              onSendFollowUp={handleSendFollowUp}
              model={resolveModelMeta(aiModel).name}
              onClear={() => {
                setRawAiResponse('');
                setDeanonymizedResult(null);
                setConversationTurns([]);
              }}
              latencyMs={aiLatencyMs}
            />
          )}
        </div>

        {/* BIDIRECTIONAL MAPPINGS REGISTRY & INSPECTOR */}
        <EntityInspector
          mappings={mappings}
          onToggleMapping={handleToggleMapping}
          onClearMappings={() => setMappings([])}
        />
      </main>

      {/* Modals */}
      <CustomEntitiesModal
        isOpen={isCustomModalOpen}
        onClose={() => setIsCustomModalOpen(false)}
        customRules={customRules}
        onAddRule={handleAddCustomRule}
        onRemoveRule={handleRemoveCustomRule}
      />

      <CategoryFilterModal
        isOpen={isCategoryModalOpen}
        onClose={() => setIsCategoryModalOpen(false)}
        excludedCategories={userExcludedCategories}
        onSaveExcludedCategories={handleSaveUserExclusions}
      />

      <AiConfigModal
        isOpen={isAiConfigOpen}
        onClose={() => setIsAiConfigOpen(false)}
        provider={aiProvider}
        onChangeProvider={setAiProvider}
        model={aiModel}
        onChangeModel={setAiModel}
        apiKey={aiApiKey}
        onChangeApiKey={setAiApiKey}
        apiKeySource={apiKeySource}
        onChangeApiKeySource={setApiKeySource}
        customApiModel={customApiModel}
        onChangeCustomApiModel={setCustomApiModel}
        currentUser={currentUser}
        publicSettings={publicSettings}
        onRefreshSession={fetchSessionAndSettings}
        onModelsLoaded={handleModelsLoaded}
      />

      <PrivacyModal
        isOpen={isPrivacyModalOpen}
        onClose={() => setIsPrivacyModalOpen(false)}
      />

      {/* Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 py-4 text-center text-xs text-slate-500 dark:text-slate-400 bg-white/40 dark:bg-slate-900/40">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>AI Anonymizer &bull; Riservatezza Prompt & Standard Italiani</span>
          <span className="flex items-center gap-1 text-[11px]">
            Nessun dato grezzo esce all'esterno &bull; 100% Elaborazione Locale
          </span>
        </div>
      </footer>
    </div>
  );
}
