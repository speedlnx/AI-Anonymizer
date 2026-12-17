import { NextRequest, NextResponse } from 'next/server';
import { estimateTokenCount, getModelMeta } from '@/lib/ai/providers';
import { requireAuth } from '@/lib/server/auth';
import { ApiKeySourcePref, resolveEffectiveApiKey } from '@/lib/server/store';

interface ChatMessageInput {
  role: 'user' | 'assistant';
  content: string;
}

interface RequestBody {
  prompt?: string;
  messages?: ChatMessageInput[];
  systemPrompt?: string;
  provider: 'openai' | 'anthropic' | 'mock';
  model: string;
  customApiModel?: string;
  apiKey?: string;
  apiKeySource?: ApiKeySourcePref;
  temperature?: number;
  forbiddenSecrets?: string[];
  stream?: boolean;
}

async function safeParseResponse(res: Response): Promise<{
  json: Record<string, unknown> | null;
  rawText: string;
}> {
  const rawText = await res.text().catch(() => '');
  if (!rawText) return { json: null, rawText: '' };
  try {
    return { json: JSON.parse(rawText) as Record<string, unknown>, rawText };
  } catch {
    return { json: null, rawText };
  }
}

export async function POST(req: NextRequest) {
  const auth = requireAuth(req);
  if (auth.error) return auth.error;

  try {
    const body: RequestBody = await req.json();
    const {
      prompt = '',
      messages: rawMessages,
      systemPrompt,
      provider,
      model,
      customApiModel,
      apiKey,
      apiKeySource = 'auto',
      temperature = 0.7,
      forbiddenSecrets = [],
      stream = false,
    } = body;

    const effectiveMessages: ChatMessageInput[] =
      Array.isArray(rawMessages) && rawMessages.length > 0
        ? rawMessages
            .filter(
              (m): m is ChatMessageInput =>
                Boolean(m) &&
                (m.role === 'user' || m.role === 'assistant') &&
                typeof m.content === 'string' &&
                m.content.trim().length > 0
            )
            .map((m) => ({ role: m.role, content: m.content }))
        : prompt && typeof prompt === 'string' && prompt.trim().length > 0
          ? [{ role: 'user', content: prompt }]
          : [];

    if (effectiveMessages.length === 0) {
      return NextResponse.json(
        {
          error: 'Prompt mancante o non valido.',
          debug: { reason: 'MISSING_PROMPT' },
        },
        { status: 400 }
      );
    }

    const combinedOutgoingText = effectiveMessages.map((m) => m.content).join('\n');

    // --- ZERO-LEAK SECURITY VERIFICATION ---
    if (Array.isArray(forbiddenSecrets) && forbiddenSecrets.length > 0) {
      for (const secret of forbiddenSecrets) {
        if (secret && typeof secret === 'string' && secret.trim().length >= 4) {
          if (combinedOutgoingText.includes(secret.trim())) {
            return NextResponse.json(
              {
                error:
                  'SECURITY_ALERT: Rilevato dato non anonimizzato nel payload in uscita! Invio bloccato per sicurezza.',
                leakedSecretPreview: `${secret.slice(0, 3)}***`,
                debug: { reason: 'ZERO_LEAK_TRIGGERED' },
              },
              { status: 403 }
            );
          }
        }
      }
    }

    // --- MOCK PROVIDER (Test locale senza API key) ---
    if (provider === 'mock') {
      const lastUserMsg =
        [...effectiveMessages].reverse().find((m) => m.role === 'user')?.content || prompt;
      const tagMatches = lastUserMsg.match(/\[[A-Z_]+_\d+\]/g) || [];
      const uniqueTags = Array.from(new Set(tagMatches));

      const tagsMentionText =
        uniqueTags.length > 0
          ? `\n\nHo elaborato i seguenti riferimenti anonimizzati ricevuti:\n${uniqueTags.map((t) => `- ${t}`).join('\n')}`
          : '';

      const turnNote =
        effectiveMessages.length > 1
          ? ` (Turno #${Math.ceil(effectiveMessages.length / 2)} della conversazione)`
          : '';

      const mockResponse = `Ricevuta la tua richiesta${turnNote}!\n\nAnalisi completata con successo in totale sicurezza. I parametri elaborati confermano che tutti i riferimenti sono stati gestiti nel pieno rispetto degli standard di anonimizzazione e riservatezza.${tagsMentionText}\n\nConfermo che l'operazione per l'entità indicata è stata registrata con esito positivo.`;

      const promptTokens = estimateTokenCount(combinedOutgoingText + (systemPrompt || ''));
      const completionTokens = estimateTokenCount(mockResponse);

      return NextResponse.json({
        content: mockResponse,
        usage: {
          promptTokens,
          completionTokens,
          totalTokens: promptTokens + completionTokens,
        },
        model: 'mock-ai-assistant',
      });
    }

    // --- OPENAI INTEGRATION ---
    if (provider === 'openai') {
      const resolvedKey = resolveEffectiveApiKey(auth.user, 'openai', apiKeySource, apiKey);
      const effectiveApiKey = resolvedKey.apiKey;

      if (!effectiveApiKey || effectiveApiKey.trim() === '') {
        return NextResponse.json(
          {
            error: 'Chiave API OpenAI non configurata (né sul profilo, né globalmente, né manualmente).',
            debug: { provider: 'openai', reason: 'MISSING_API_KEY', apiKeySource },
          },
          { status: 400 }
        );
      }

      const meta = getModelMeta(model || 'gpt-4o');
      let targetModel = customApiModel?.trim() || meta.apiModelId || 'gpt-4o';

      const messages: Array<{ role: string; content: string }> = [];
      if (systemPrompt && systemPrompt.trim()) {
        messages.push({ role: 'system', content: systemPrompt });
      }
      for (const m of effectiveMessages) {
        messages.push({ role: m.role, content: m.content });
      }

      const callOpenAI = async (modelName: string, useStream: boolean) => {
        const lower = modelName.toLowerCase();
        const supportsTemp =
          !lower.startsWith('o1') && !lower.startsWith('o3') && !lower.startsWith('o4');
        const payload: Record<string, unknown> = {
          model: modelName,
          messages,
          stream: useStream,
        };
        if (supportsTemp) {
          payload.temperature = temperature;
        }
        if (useStream) {
          payload.stream_options = { include_usage: true };
        }
        return fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${effectiveApiKey.trim()}`,
          },
          body: JSON.stringify(payload),
        });
      };

      let response = await callOpenAI(targetModel, stream);
      const attemptedModels = [targetModel];

      // Fallback if model not found
      if (!response.ok && targetModel !== 'gpt-4o') {
        const { json: errorPeek } = await safeParseResponse(response.clone());
        const errObj = (errorPeek?.error as { code?: string; message?: string } | undefined) || {};
        if (errObj.code === 'model_not_found' || errObj.message?.includes('model')) {
          console.warn(`OpenAI model "${targetModel}" not found, retrying with "gpt-4o"...`);
          attemptedModels.push('gpt-4o');
          const retryRes = await callOpenAI('gpt-4o', stream);
          if (retryRes.ok) {
            response = retryRes;
            targetModel = 'gpt-4o';
          }
        }
      }

      if (!response.ok) {
        const { json: errorData, rawText } = await safeParseResponse(response);
        const errObj = (errorData?.error as { message?: string } | undefined) || {};
        const rawMessage =
          errObj.message ||
          `Errore OpenAI (${response.status}): ${response.statusText || rawText.slice(0, 180)}`;

        return NextResponse.json(
          {
            error: `Errore OpenAI: ${rawMessage}`,
            debug: {
              provider: 'openai',
              endpoint: 'https://api.openai.com/v1/chat/completions',
              httpStatus: response.status,
              statusText: response.statusText,
              modelRequested: model,
              apiModelAttempted: targetModel,
              allAttemptedModels: attemptedModels,
              rawError: errorData || rawText.slice(0, 500),
              hint: rawMessage.includes('model')
                ? 'Il modello specificato non è disponibile per la tua API key OpenAI. Prova a selezionare GPT-4o o GPT-4o Mini nelle impostazioni.'
                : 'Verifica la validità della chiave API e la disponibilità di crediti OpenAI.',
            },
          },
          { status: response.status >= 400 ? response.status : 502 }
        );
      }

      if (stream && response.body) {
        const encoder = new TextEncoder();
        const decoder = new TextDecoder();
        const upstreamBody = response.body;

        const ndjsonStream = new ReadableStream({
          async start(controller) {
            const sendLine = (obj: Record<string, unknown>) => {
              controller.enqueue(encoder.encode(`${JSON.stringify(obj)}\n`));
            };

            let fullText = '';
            let finalModel = meta.name || model;
            let finishReason: string | null = null;
            let promptTokens = 0;
            let completionTokens = 0;
            let totalTokens = 0;
            let cachedTokens = 0;
            let buffer = '';

            try {
              const reader = upstreamBody.getReader();
              while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                buffer += decoder.decode(value, { stream: true });
                const lines = buffer.split(/\r?\n/);
                buffer = lines.pop() || '';

                for (const line of lines) {
                  const trimmed = line.trim();
                  if (!trimmed.startsWith('data:')) continue;
                  const payloadStr = trimmed.slice(5).trim();
                  if (!payloadStr || payloadStr === '[DONE]') continue;

                  try {
                    const parsed = JSON.parse(payloadStr) as {
                      model?: string;
                      choices?: Array<{
                        delta?: { content?: string };
                        finish_reason?: string | null;
                      }>;
                      usage?: {
                        prompt_tokens?: number;
                        completion_tokens?: number;
                        total_tokens?: number;
                        prompt_tokens_details?: { cached_tokens?: number };
                      };
                    };
                    if (parsed.model) finalModel = parsed.model;
                    const choice = parsed.choices?.[0];
                    if (choice?.delta?.content) {
                      fullText += choice.delta.content;
                      sendLine({ type: 'delta', text: choice.delta.content });
                    }
                    if (choice?.finish_reason) {
                      finishReason = choice.finish_reason;
                    }
                    if (parsed.usage) {
                      promptTokens = parsed.usage.prompt_tokens ?? promptTokens;
                      completionTokens = parsed.usage.completion_tokens ?? completionTokens;
                      totalTokens = parsed.usage.total_tokens ?? totalTokens;
                      cachedTokens =
                        parsed.usage.prompt_tokens_details?.cached_tokens ?? cachedTokens;
                    }
                  } catch {
                    // ignore partial/non-JSON SSE lines
                  }
                }
              }

              const finalPromptToks = promptTokens || estimateTokenCount(prompt);
              const finalCompToks = completionTokens || estimateTokenCount(fullText);
              const finalTotalToks = totalTokens || finalPromptToks + finalCompToks;

              sendLine({
                type: 'done',
                content: fullText,
                usage: {
                  promptTokens: finalPromptToks,
                  completionTokens: finalCompToks,
                  totalTokens: finalTotalToks,
                  cachedTokens,
                },
                model: finalModel,
                truncated: finishReason === 'length',
                stopReason: finishReason,
                keySourceUsed: resolvedKey.sourceUsed,
              });
            } catch (err: unknown) {
              sendLine({
                type: 'error',
                error: err instanceof Error ? err.message : 'Errore durante lo streaming OpenAI.',
                debug: { provider: 'openai', exception: String(err) },
              });
            } finally {
              controller.close();
            }
          },
        });

        return new Response(ndjsonStream, {
          headers: {
            'Content-Type': 'application/x-ndjson; charset=utf-8',
            'Cache-Control': 'no-cache, no-transform',
            'X-Accel-Buffering': 'no',
          },
        });
      }

      const { json: data, rawText } = await safeParseResponse(response);
      if (!data) {
        return NextResponse.json(
          {
            error: `OpenAI ha restituito una risposta non JSON (HTTP ${response.status}).`,
            debug: { provider: 'openai', rawPreview: rawText.slice(0, 500) },
          },
          { status: 502 }
        );
      }
      const choices = data.choices as
        | Array<{ message?: { content?: string }; finish_reason?: string }>
        | undefined;
      const content = choices?.[0]?.message?.content || '';
      const rawUsage = data.usage as
        | {
            prompt_tokens?: number;
            completion_tokens?: number;
            total_tokens?: number;
            prompt_tokens_details?: { cached_tokens?: number };
          }
        | undefined;
      const cachedTokens = rawUsage?.prompt_tokens_details?.cached_tokens ?? 0;
      const promptTokens = rawUsage?.prompt_tokens ?? estimateTokenCount(prompt);
      const completionTokens = rawUsage?.completion_tokens ?? estimateTokenCount(content);
      const totalTokens = rawUsage?.total_tokens ?? promptTokens + completionTokens;

      return NextResponse.json({
        content,
        usage: {
          promptTokens,
          completionTokens,
          totalTokens,
          cachedTokens,
        },
        model: (typeof data.model === 'string' && data.model) || meta.name || model,
        truncated: choices?.[0]?.finish_reason === 'length',
        stopReason: choices?.[0]?.finish_reason || null,
        keySourceUsed: resolvedKey.sourceUsed,
      });
    }

    // --- ANTHROPIC CLAUDE INTEGRATION ---
    if (provider === 'anthropic') {
      const resolvedKey = resolveEffectiveApiKey(auth.user, 'anthropic', apiKeySource, apiKey);
      const effectiveApiKey = resolvedKey.apiKey;

      if (!effectiveApiKey || effectiveApiKey.trim() === '') {
        return NextResponse.json(
          {
            error: 'Chiave API Anthropic Claude non configurata (né sul profilo, né globalmente, né manualmente).',
            debug: { provider: 'anthropic', reason: 'MISSING_API_KEY', apiKeySource },
          },
          { status: 400 }
        );
      }

      const meta = getModelMeta(model || 'claude-haiku-5-5');
      let targetModel = customApiModel?.trim() || meta.apiModelId || 'claude-haiku-5-5';

      // Auto-sanitize obsolete/legacy 3.x or alias model strings
      if (
        targetModel === 'claude-3-haiku-20240307' ||
        targetModel === 'claude-3-5-haiku-20241022' ||
        targetModel === 'claude-5-5-haiku'
      ) {
        targetModel = 'claude-haiku-5-5';
      } else if (
        targetModel === 'claude-3-5-sonnet-20241022' ||
        targetModel === 'claude-3-sonnet-20240229' ||
        targetModel === 'claude-5-5-sonnet'
      ) {
        targetModel = 'claude-sonnet-5-5';
      } else if (
        targetModel === 'claude-3-opus-20240229' ||
        targetModel === 'claude-5-5-opus'
      ) {
        targetModel = 'claude-opus-5-5';
      } else if (targetModel === 'claude-5-2-fable') {
        targetModel = 'claude-fable-5-2';
      }

      // Default system instruction to ensure prompt placeholder preservation & enable prompt caching
      const defaultSystemInstruction =
        "Sei un assistente AI professionale, accurato e sicuro. Ricevi testi pre-anonimizzati secondo rigorosi criteri di riservatezza GDPR. Rispondi con precisione alle richieste dell'utente preservando fedelmente e senza alcuna alterazione tutti i segnaposto ed etichette tra parentesi quadre (ad es. [CODICE_FISCALE_1], [IBAN_1], [EMAIL_1], [DOCUMENT_ID_1], ecc.), così che possano essere de-anonimizzati automaticamente nella restituzione finale.";

      const effectiveSystem =
        systemPrompt && systemPrompt.trim() ? systemPrompt.trim() : defaultSystemInstruction;

      type TuningMode = 'disabled' | 'between_tools' | 'effort_only' | 'none';

      const callAnthropic = async (
        modelName: string,
        useStream: boolean,
        tuningMode: TuningMode = 'disabled'
      ) => {
        // PROMPT CACHING & CLAUDE 5.x LATENCY RULES:
        // 1. temperature is deprecated on Claude 5.x and MUST be omitted
        // 2. cache_control: { type: 'ephemeral' } enables prompt caching (up to 90% input cost discount)
        // 3. Haiku 5.5 supports thinking: { type: 'disabled' }; Sonnet 5.5 uses { type: 'between_tools' }
        //    with output_config: { effort: 'low' } to eliminate up-front thinking latency.
        const bodyPayload: Record<string, unknown> = {
          model: modelName,
          max_tokens: meta.maxOutputTokens || 32768,
          stream: useStream,
          system: [
            {
              type: 'text',
              text: effectiveSystem,
              cache_control: { type: 'ephemeral' },
            },
          ],
          messages: effectiveMessages.map((m, idx) => {
            const isLast = idx === effectiveMessages.length - 1;
            if (isLast) {
              return {
                role: m.role,
                content: [
                  {
                    type: 'text',
                    text: m.content,
                    cache_control: { type: 'ephemeral' },
                  },
                ],
              };
            }
            return { role: m.role, content: m.content };
          }),
        };

        if (tuningMode === 'disabled') {
          bodyPayload.thinking = { type: 'disabled' };
          bodyPayload.output_config = { effort: 'low' };
        } else if (tuningMode === 'between_tools') {
          bodyPayload.thinking = { type: 'between_tools' };
          bodyPayload.output_config = { effort: 'low' };
        } else if (tuningMode === 'effort_only') {
          bodyPayload.output_config = { effort: 'low' };
        }

        return fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': effectiveApiKey.trim(),
            'anthropic-version': '2023-06-01',
          },
          body: JSON.stringify(bodyPayload),
        });
      };

      const callAnthropicWithTuning = async (modelName: string, useStream: boolean) => {
        const lower = modelName.toLowerCase();
        const sequence: TuningMode[] = lower.includes('sonnet-5-5')
          ? ['between_tools', 'effort_only', 'none']
          : ['disabled', 'between_tools', 'effort_only', 'none'];

        let res = await callAnthropic(modelName, useStream, sequence[0]);
        for (let i = 1; i < sequence.length; i++) {
          if (res.ok || res.status !== 400) break;
          const { json: errPeek } = await safeParseResponse(res.clone());
          const msg = (
            (errPeek?.error as { message?: string } | undefined)?.message || ''
          ).toLowerCase();
          if (
            msg.includes('thinking') ||
            msg.includes('output_config') ||
            msg.includes('between_tools') ||
            msg.includes('effort')
          ) {
            res = await callAnthropic(modelName, useStream, sequence[i]);
          } else {
            break;
          }
        }
        return res;
      };

      // --- STREAMING PATH (Returns immediately with X-Accel-Buffering: no + heartbeats to prevent OpenResty/Nginx 504) ---
      if (stream) {
        const encoder = new TextEncoder();
        const decoder = new TextDecoder();

        const ndjsonStream = new ReadableStream({
          async start(controller) {
            const sendLine = (obj: Record<string, unknown>) => {
              try {
                controller.enqueue(encoder.encode(`${JSON.stringify(obj)}\n`));
              } catch {
                // stream already closed
              }
            };

            // Send immediate first byte + periodic keep-alive pings while waiting for Anthropic
            sendLine({ type: 'ping' });
            const heartbeat = setInterval(() => sendLine({ type: 'ping' }), 3000);

            try {
              let response = await callAnthropicWithTuning(targetModel, true);
              const attemptedModels = [targetModel];

              if (!response.ok) {
                const { json: errorPeek } = await safeParseResponse(response.clone());
                const errObj =
                  (errorPeek?.error as { type?: string; message?: string } | undefined) || {};
                const isModelError =
                  errObj.type === 'not_found_error' ||
                  (typeof errObj.message === 'string' && errObj.message.includes('model:')) ||
                  response.status === 404;

                if (isModelError) {
                  const fallbackCandidates = [
                    'claude-haiku-5-5',
                    'claude-sonnet-5-5',
                    'claude-opus-5-5',
                    'claude-fable-5-2',
                  ];
                  for (const fallback of fallbackCandidates) {
                    if (!attemptedModels.includes(fallback)) {
                      attemptedModels.push(fallback);
                      const retryRes = await callAnthropicWithTuning(fallback, true);
                      if (retryRes.ok) {
                        response = retryRes;
                        targetModel = fallback;
                        break;
                      }
                    }
                  }
                }
              }

              if (!response.ok || !response.body) {
                const { json: errorData, rawText } = await safeParseResponse(response);
                const errObj =
                  (errorData?.error as { type?: string; message?: string } | undefined) || {};
                const rawMessage =
                  errObj.message ||
                  `Errore Claude HTTP ${response.status} (${response.statusText || 'Gateway/Network Error'})`;

                let hint =
                  'Controlla che la chiave API sia corretta e che il tuo account Anthropic abbia crediti.';
                if (!errorData && rawText.trim().startsWith('<')) {
                  hint = `Il gateway di Anthropic ha restituito HTML invece di JSON (HTTP ${response.status}). Riprova tra qualche secondo.`;
                } else if (rawMessage.includes('model:') || errObj.type === 'not_found_error') {
                  hint = `Anthropic ha rifiutato l'identificativo '${targetModel}'. Apri "Configura AI" -> "Aggiorna modelli" per selezionare un modello abilitato.`;
                } else if (errObj.type === 'authentication_error') {
                  hint =
                    'La chiave API Anthropic fornita non è valida o è scaduta. Controlla la Claude Console.';
                } else if (
                  rawMessage.includes('credit') ||
                  rawMessage.includes('balance') ||
                  rawMessage.includes('quota')
                ) {
                  hint = 'Il saldo crediti del tuo account Anthropic è esaurito.';
                }

                sendLine({
                  type: 'error',
                  error: `Errore Anthropic Claude: ${rawMessage}`,
                  debug: {
                    provider: 'anthropic',
                    endpoint: 'https://api.anthropic.com/v1/messages',
                    httpStatus: response.status,
                    statusText: response.statusText,
                    modelRequested: model,
                    apiModelAttempted: targetModel,
                    allAttemptedModels: attemptedModels,
                    rawError: errorData || rawText.slice(0, 600),
                    hint,
                  },
                });
                return;
              }

              let fullText = '';
              let finalModel = meta.name || model;
              let stopReason: string | null = null;
              let inputTokens = 0;
              let outputTokens = 0;
              let cacheCreationTokens = 0;
              let cacheReadTokens = 0;
              const blockTypes: string[] = [];
              let buffer = '';

              const reader = response.body.getReader();
              while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                buffer += decoder.decode(value, { stream: true });
                const lines = buffer.split(/\r?\n/);
                buffer = lines.pop() || '';

                for (const line of lines) {
                  const trimmed = line.trim();
                  if (!trimmed.startsWith('data:')) continue;
                  const payloadStr = trimmed.slice(5).trim();
                  if (!payloadStr || payloadStr === '[DONE]') continue;

                  try {
                    const evt = JSON.parse(payloadStr) as {
                      type?: string;
                      message?: {
                        model?: string;
                        usage?: {
                          input_tokens?: number;
                          output_tokens?: number;
                          cache_creation_input_tokens?: number;
                          cache_read_input_tokens?: number;
                        };
                      };
                      content_block?: { type?: string };
                      delta?: {
                        type?: string;
                        text?: string;
                        stop_reason?: string;
                      };
                      usage?: {
                        input_tokens?: number;
                        output_tokens?: number;
                        cache_creation_input_tokens?: number;
                        cache_read_input_tokens?: number;
                      };
                      error?: { message?: string; type?: string };
                    };

                    if (evt.type === 'error') {
                      sendLine({
                        type: 'error',
                        error: `Errore Anthropic Claude: ${evt.error?.message || 'Errore stream'}`,
                        debug: { provider: 'anthropic', rawError: evt.error },
                      });
                      return;
                    }

                    if (evt.type === 'message_start' && evt.message) {
                      if (evt.message.model) finalModel = evt.message.model;
                      if (evt.message.usage) {
                        inputTokens = evt.message.usage.input_tokens ?? inputTokens;
                        outputTokens = evt.message.usage.output_tokens ?? outputTokens;
                        cacheCreationTokens =
                          evt.message.usage.cache_creation_input_tokens ?? cacheCreationTokens;
                        cacheReadTokens =
                          evt.message.usage.cache_read_input_tokens ?? cacheReadTokens;
                      }
                    } else if (evt.type === 'content_block_start' && evt.content_block?.type) {
                      blockTypes.push(evt.content_block.type);
                    } else if (evt.type === 'content_block_delta') {
                      if (evt.delta?.type === 'text_delta' && typeof evt.delta.text === 'string') {
                        fullText += evt.delta.text;
                        sendLine({ type: 'delta', text: evt.delta.text });
                      }
                    } else if (evt.type === 'message_delta') {
                      if (evt.delta?.stop_reason) stopReason = evt.delta.stop_reason;
                      if (evt.usage) {
                        outputTokens = evt.usage.output_tokens ?? outputTokens;
                        inputTokens = evt.usage.input_tokens ?? inputTokens;
                        cacheCreationTokens =
                          evt.usage.cache_creation_input_tokens ?? cacheCreationTokens;
                        cacheReadTokens = evt.usage.cache_read_input_tokens ?? cacheReadTokens;
                      }
                    }
                  } catch {
                    // ignore non-JSON SSE lines
                  }
                }
              }

              const trimmedText = fullText.trim();
              if (!trimmedText) {
                const hasThinkingOnly =
                  blockTypes.includes('thinking') && !blockTypes.includes('text');
                const hint =
                  stopReason === 'max_tokens' && hasThinkingOnly
                    ? 'Il modello ha consumato tutto il budget di output nella fase di ragionamento (thinking) senza produrre testo finale.'
                    : `Anthropic ha completato lo stream senza blocchi testuali (stop_reason: ${stopReason || 'unknown'}, blocchi: ${blockTypes.join(', ') || 'nessuno'}).`;
                sendLine({
                  type: 'error',
                  error: 'Claude ha restituito una risposta vuota (nessun testo visibile).',
                  debug: {
                    provider: 'anthropic',
                    modelRequested: model,
                    apiModelUsed: finalModel,
                    stopReason,
                    contentBlockTypes: blockTypes,
                    hint,
                  },
                });
                return;
              }

              const totalPromptTokens =
                inputTokens + cacheCreationTokens + cacheReadTokens > 0
                  ? inputTokens + cacheCreationTokens + cacheReadTokens
                  : estimateTokenCount(prompt);
              const totalCompletionTokens =
                outputTokens > 0 ? outputTokens : estimateTokenCount(trimmedText);

              sendLine({
                type: 'done',
                content: fullText,
                usage: {
                  promptTokens: totalPromptTokens,
                  completionTokens: totalCompletionTokens,
                  totalTokens: totalPromptTokens + totalCompletionTokens,
                  cacheCreationInputTokens: cacheCreationTokens,
                  cacheReadInputTokens: cacheReadTokens,
                  cachedTokens: cacheReadTokens,
                },
                model: finalModel,
                truncated: stopReason === 'max_tokens',
                stopReason,
                keySourceUsed: resolvedKey.sourceUsed,
              });
            } catch (err: unknown) {
              sendLine({
                type: 'error',
                error: err instanceof Error ? err.message : 'Errore durante lo streaming Anthropic.',
                debug: { provider: 'anthropic', exception: String(err) },
              });
            } finally {
              clearInterval(heartbeat);
              controller.close();
            }
          },
        });

        return new Response(ndjsonStream, {
          headers: {
            'Content-Type': 'application/x-ndjson; charset=utf-8',
            'Cache-Control': 'no-cache, no-transform',
            'X-Accel-Buffering': 'no',
          },
        });
      }

      let response = await callAnthropicWithTuning(targetModel, false);
      const attemptedModels = [targetModel];

      // If Anthropic returns model not found, automatically try official 5.x fallbacks
      if (!response.ok) {
        const { json: errorPeek } = await safeParseResponse(response.clone());
        const errObj = (errorPeek?.error as { type?: string; message?: string } | undefined) || {};
        const isModelError =
          errObj.type === 'not_found_error' ||
          (typeof errObj.message === 'string' && errObj.message.includes('model:')) ||
          response.status === 404;

        if (isModelError) {
          const fallbackCandidates = [
            'claude-haiku-5-5',
            'claude-sonnet-5-5',
            'claude-opus-5-5',
            'claude-fable-5-2',
          ];
          for (const fallback of fallbackCandidates) {
            if (!attemptedModels.includes(fallback)) {
              console.warn(
                `Anthropic model "${targetModel}" returned ${errObj.type || response.status}, retrying with fallback "${fallback}"...`
              );
              attemptedModels.push(fallback);
              const retryRes = await callAnthropicWithTuning(fallback, false);
              if (retryRes.ok) {
                response = retryRes;
                targetModel = fallback;
                break;
              }
            }
          }
        }
      }

      if (!response.ok) {
        const { json: errorData, rawText } = await safeParseResponse(response);
        const errObj = (errorData?.error as { type?: string; message?: string } | undefined) || {};
        const rawMessage =
          errObj.message ||
          `Errore Claude HTTP ${response.status} (${response.statusText || 'Gateway/Network Error'})`;

        let hint =
          'Controlla che la chiave API sia corretta e che il tuo account Anthropic abbia crediti.';
        if (!errorData && rawText.trim().startsWith('<')) {
          hint = `Il gateway di Anthropic o un proxy intermedio ha restituito una pagina HTML invece di JSON (HTTP ${response.status}). Riprova tra qualche secondo.`;
        } else if (rawMessage.includes('model:') || errObj.type === 'not_found_error') {
          hint = `Anthropic ha rifiutato l'identificativo '${targetModel}'. Apri "Configura AI" -> "Aggiorna modelli" per selezionare un modello abilitato sul tuo account.`;
        } else if (errObj.type === 'authentication_error') {
          hint =
            'La chiave API Anthropic fornita non è valida o è scaduta. Controlla la Claude Console (https://platform.claude.com/dashboard).';
        } else if (
          rawMessage.includes('credit') ||
          rawMessage.includes('balance') ||
          rawMessage.includes('quota')
        ) {
          hint =
            'Il saldo crediti del tuo account Anthropic è esaurito. Effettua una ricarica nella console Anthropic.';
        }

        return NextResponse.json(
          {
            error: `Errore Anthropic Claude: ${rawMessage}`,
            debug: {
              provider: 'anthropic',
              endpoint: 'https://api.anthropic.com/v1/messages',
              httpStatus: response.status,
              statusText: response.statusText,
              modelRequested: model,
              apiModelAttempted: targetModel,
              allAttemptedModels: attemptedModels,
              rawError: errorData || rawText.slice(0, 600),
              hint,
            },
          },
          { status: response.status >= 400 ? response.status : 502 }
        );
      }

      // --- NON-STREAMING FALLBACK PATH ---
      const { json: data, rawText } = await safeParseResponse(response);
      if (!data) {
        return NextResponse.json(
          {
            error: `Anthropic ha restituito una risposta non JSON (HTTP ${response.status}).`,
            debug: {
              provider: 'anthropic',
              httpStatus: response.status,
              rawPreview: rawText.slice(0, 600),
              hint: 'Il gateway o un proxy ha restituito HTML invece di JSON (es. timeout 504).',
            },
          },
          { status: 502 }
        );
      }

      const contentBlocks = Array.isArray(data.content)
        ? (data.content as Array<{ type?: string; text?: string; thinking?: string }>)
        : [];
      const textContent = contentBlocks
        .filter((c) => c.type === 'text' && typeof c.text === 'string')
        .map((c) => c.text as string)
        .join('\n')
        .trim();

      if (!textContent) {
        const blockTypes = contentBlocks.map((c) => c.type || 'unknown');
        const stopReason = (typeof data.stop_reason === 'string' && data.stop_reason) || 'unknown';
        const hasThinkingOnly = blockTypes.includes('thinking') && !blockTypes.includes('text');
        const hint =
          stopReason === 'max_tokens' && hasThinkingOnly
            ? 'Il modello ha consumato tutto il budget di output (max_tokens) nella fase di ragionamento (thinking) senza produrre testo finale.'
            : `Anthropic ha restituito HTTP 200 ma nessun blocco testuale utilizzabile (stop_reason: ${stopReason}, blocchi: ${blockTypes.join(', ') || 'nessuno'}).`;

        return NextResponse.json(
          {
            error: 'Claude ha restituito una risposta vuota (nessun testo visibile).',
            debug: {
              provider: 'anthropic',
              modelRequested: model,
              apiModelUsed: (typeof data.model === 'string' && data.model) || targetModel,
              stopReason,
              contentBlockTypes: blockTypes,
              usage: data.usage,
              rawResponse: data,
              hint,
            },
          },
          { status: 502 }
        );
      }

      const content = textContent;
      const rawUsage = data.usage as
        | {
            input_tokens?: number;
            output_tokens?: number;
            cache_creation_input_tokens?: number;
            cache_read_input_tokens?: number;
          }
        | undefined;
      const inputTokens = rawUsage?.input_tokens ?? 0;
      const outputTokens = rawUsage?.output_tokens ?? 0;
      const cacheCreationTokens = rawUsage?.cache_creation_input_tokens ?? 0;
      const cacheReadTokens = rawUsage?.cache_read_input_tokens ?? 0;

      const totalPromptTokens =
        inputTokens + cacheCreationTokens + cacheReadTokens > 0
          ? inputTokens + cacheCreationTokens + cacheReadTokens
          : estimateTokenCount(prompt);

      const totalCompletionTokens =
        outputTokens > 0 ? outputTokens : estimateTokenCount(content);

      return NextResponse.json({
        content,
        usage: {
          promptTokens: totalPromptTokens,
          completionTokens: totalCompletionTokens,
          totalTokens: totalPromptTokens + totalCompletionTokens,
          cacheCreationInputTokens: cacheCreationTokens,
          cacheReadInputTokens: cacheReadTokens,
          cachedTokens: cacheReadTokens,
        },
        model: (typeof data.model === 'string' && data.model) || meta.name || model,
        truncated: data.stop_reason === 'max_tokens',
        stopReason: (typeof data.stop_reason === 'string' && data.stop_reason) || null,
        keySourceUsed: resolvedKey.sourceUsed,
      });
    }

    return NextResponse.json(
      {
        error: `Provider "${provider}" non supportato.`,
        debug: { provider },
      },
      { status: 400 }
    );
  } catch (error: unknown) {
    console.error('API Chat Error:', error);
    const message = error instanceof Error ? error.message : 'Errore interno del server';
    return NextResponse.json(
      {
        error: message,
        debug: { exception: message },
      },
      { status: 500 }
    );
  }
}
