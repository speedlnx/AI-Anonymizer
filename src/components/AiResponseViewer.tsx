'use client';

import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Bot,
  Copy,
  Check,
  ArrowLeftRight,
  ShieldCheck,
  Clock,
  Maximize2,
  Minimize2,
  FileText,
  FileCode,
  X,
  Send,
  User as UserIcon,
  Loader2,
} from 'lucide-react';
import { ChatTurn, DeanonymizationResult } from '@/lib/anonymizer/types';
import { renderMarkdownToHtml } from '@/lib/markdown';
import { copyToClipboard } from '@/lib/clipboard';

interface AiResponseViewerProps {
  rawResponse: string;
  deanonymizedResult: DeanonymizationResult | null;
  turns?: ChatTurn[];
  isSending?: boolean;
  onSendFollowUp?: (text: string) => Promise<void> | void;
  model: string;
  onClear: () => void;
  latencyMs?: number;
}

export function AiResponseViewer({
  rawResponse,
  deanonymizedResult,
  turns = [],
  isSending = false,
  onSendFollowUp,
  model,
  onClear,
  latencyMs,
}: AiResponseViewerProps) {
  const [activeTab, setActiveTab] = useState<'restored' | 'raw'>('restored');
  const [renderMarkdown, setRenderMarkdown] = useState<boolean>(true);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [copied, setCopied] = useState(false);
  const [followUpInput, setFollowUpInput] = useState('');
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  // Close fullscreen on ESC key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFullscreen) {
        setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isFullscreen]);

  // Auto-scroll to bottom when new turns or streamed tokens arrive
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [rawResponse, turns.length]);

  const restoredText = deanonymizedResult ? deanonymizedResult.restoredText : rawResponse;
  const restorationsCount = useMemo(() => {
    if (turns.length > 0) {
      return turns
        .filter((t) => t.role === 'assistant')
        .reduce((acc, t) => acc + (t.deanonymizedResult?.restorationsCount || 0), 0);
    }
    return deanonymizedResult ? deanonymizedResult.restorationsCount : 0;
  }, [turns, deanonymizedResult]);

  const currentTextToDisplay = activeTab === 'restored' ? restoredText : rawResponse;

  // Render markdown with self-contained, zero-dependency renderer
  const parsedHtml = useMemo(() => {
    if (!currentTextToDisplay) return '';
    try {
      return renderMarkdownToHtml(currentTextToDisplay);
    } catch (err) {
      console.error('Markdown parse error:', err);
      return '';
    }
  }, [currentTextToDisplay]);

  const hasContent = Boolean(rawResponse) || turns.length > 0;
  if (!hasContent) return null;

  const handleCopy = async () => {
    const ok = await copyToClipboard(currentTextToDisplay);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleFollowUpSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = followUpInput.trim();
    if (!trimmed || isSending || !onSendFollowUp) return;
    setFollowUpInput('');
    await onSendFollowUp(trimmed);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleFollowUpSubmit();
    }
  };

  const isMultiTurn = turns.length > 2;

  return (
    <div
      className={`bg-white dark:bg-slate-900 flex flex-col ${
        isFullscreen
          ? 'fixed inset-0 z-50 p-3 sm:p-6 bg-slate-950/85 backdrop-blur-md justify-center items-center'
          : 'border-2 border-indigo-200 dark:border-indigo-900/60 rounded-2xl shadow-md overflow-hidden transition-all'
      }`}
    >
      <div
        className={`w-full flex flex-col bg-white dark:bg-slate-900 ${
          isFullscreen
            ? 'max-w-6xl h-[94vh] border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl overflow-hidden'
            : ''
        }`}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-gradient-to-r from-indigo-50/80 to-slate-50 dark:from-indigo-950/40 dark:to-slate-900 border-b border-indigo-100 dark:border-indigo-900/50">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center shadow-xs shrink-0">
              <Bot className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {isMultiTurn ? 'Conversazione AI' : "Risposta Ricevuta dall'AI"}
                </h3>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-900/60 text-indigo-800 dark:text-indigo-200 font-mono">
                  {model}
                </span>
                {isMultiTurn && (
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                    {Math.ceil(turns.length / 2)} turni
                  </span>
                )}
                {isFullscreen && (
                  <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300">
                    Fullscreen
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                {latencyMs && (
                  <span className="flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {latencyMs}ms
                  </span>
                )}
                {restorationsCount > 0 && (
                  <span className="text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1">
                    <ArrowLeftRight className="w-3 h-3" />
                    {restorationsCount} etichette ripristinate con i dati originali
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Controls: Tabs, Markdown Toggle, Fullscreen, Copy */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Tab Switcher: Restored vs Raw */}
            <div className="flex rounded-lg bg-slate-200/70 dark:bg-slate-800 p-0.5 text-xs font-medium">
              <button
                type="button"
                onClick={() => setActiveTab('restored')}
                className={`px-3 py-1 rounded-md transition-all ${
                  activeTab === 'restored'
                    ? 'bg-white dark:bg-slate-700 text-indigo-700 dark:text-indigo-300 font-bold shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Ripristinata
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('raw')}
                className={`px-3 py-1 rounded-md transition-all ${
                  activeTab === 'raw'
                    ? 'bg-white dark:bg-slate-700 text-indigo-700 dark:text-indigo-300 font-bold shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Grezza (Tag)
              </button>
            </div>

            {/* Markdown Toggle */}
            <button
              type="button"
              onClick={() => setRenderMarkdown(!renderMarkdown)}
              title={
                renderMarkdown
                  ? 'Mostra testo non formattato'
                  : 'Interpreta e formatta come Markdown'
              }
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                renderMarkdown
                  ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800'
                  : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:bg-slate-50'
              }`}
            >
              {renderMarkdown ? (
                <>
                  <FileText className="w-3.5 h-3.5" />
                  <span>Markdown</span>
                </>
              ) : (
                <>
                  <FileCode className="w-3.5 h-3.5" />
                  <span>Testo Grezzo</span>
                </>
              )}
            </button>

            {/* Copy Button */}
            <button
              type="button"
              onClick={handleCopy}
              title="Copia l'ultima risposta AI"
              className="flex items-center gap-1 px-3 py-1 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg transition-colors text-xs font-medium border border-slate-200 dark:border-slate-700 shadow-xs"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Copiato</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copia</span>
                </>
              )}
            </button>

            {/* Fullscreen Toggle */}
            <button
              type="button"
              onClick={() => setIsFullscreen(!isFullscreen)}
              title={isFullscreen ? 'Riduci finestra (Esc)' : 'Apri a schermo intero'}
              className="p-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors border border-slate-200 dark:border-slate-700"
            >
              {isFullscreen ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </button>

            {isFullscreen && (
              <button
                type="button"
                onClick={() => setIsFullscreen(false)}
                title="Chiudi schermo intero"
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Content Area */}
        <div className="p-4 bg-white dark:bg-slate-900 flex-1 overflow-hidden flex flex-col gap-3">
          <div
            ref={scrollContainerRef}
            className={`w-full overflow-y-auto font-sans leading-relaxed text-slate-800 dark:text-slate-200 p-4 bg-slate-50/70 dark:bg-slate-800/40 rounded-xl border border-slate-200/60 dark:border-slate-800 select-text space-y-4 ${
              isFullscreen ? 'flex-1 min-h-[300px]' : 'min-h-[160px] max-h-[760px]'
            }`}
          >
            {isMultiTurn ? (
              turns.map((turn, idx) => {
                // Skip initial user prompt at idx 0 since it's already visible in the DualEditor above
                if (idx === 0 && turn.role === 'user') return null;

                if (turn.role === 'user') {
                  const userText =
                    activeTab === 'restored' ? turn.originalText : turn.anonymizedText;
                  return (
                    <div key={turn.id} className="flex justify-end">
                      <div className="max-w-[85%] rounded-2xl rounded-tr-sm px-4 py-2.5 bg-indigo-600 text-white text-xs sm:text-sm shadow-xs">
                        <div className="flex items-center gap-1.5 text-[10px] text-indigo-100 font-semibold mb-1">
                          <UserIcon className="w-3 h-3" />
                          <span>
                            Tu {activeTab === 'raw' ? '(inviato anonimizzato)' : ''}
                          </span>
                        </div>
                        <div className="whitespace-pre-wrap">{userText}</div>
                      </div>
                    </div>
                  );
                }

                const assistantText =
                  activeTab === 'restored'
                    ? turn.deanonymizedResult?.restoredText || turn.anonymizedText
                    : turn.anonymizedText;

                return (
                  <div
                    key={turn.id}
                    className="rounded-2xl rounded-tl-sm p-3.5 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80 shadow-xs"
                  >
                    <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400 mb-2 pb-1.5 border-b border-slate-100 dark:border-slate-800">
                      <span className="flex items-center gap-1 font-semibold text-indigo-600 dark:text-indigo-400">
                        <Bot className="w-3 h-3" />
                        {turn.model || model}
                      </span>
                      <div className="flex items-center gap-2">
                        {turn.deanonymizedResult &&
                          turn.deanonymizedResult.restorationsCount > 0 && (
                            <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                              {turn.deanonymizedResult.restorationsCount} tag ripristinati
                            </span>
                          )}
                        {turn.latencyMs && <span>{turn.latencyMs}ms</span>}
                      </div>
                    </div>
                    {renderMarkdown ? (
                      <div
                        className="markdown-body text-slate-800 dark:text-slate-200"
                        dangerouslySetInnerHTML={{
                          __html: renderMarkdownToHtml(assistantText),
                        }}
                      />
                    ) : (
                      <div className="whitespace-pre-wrap text-sm font-mono">
                        {assistantText}
                      </div>
                    )}
                  </div>
                );
              })
            ) : renderMarkdown ? (
              <div
                className="markdown-body text-slate-800 dark:text-slate-200"
                dangerouslySetInnerHTML={{ __html: parsedHtml }}
              />
            ) : (
              <div className="whitespace-pre-wrap text-sm font-mono">{currentTextToDisplay}</div>
            )}
          </div>

          {/* Follow-up composer */}
          {onSendFollowUp && (
            <form
              onSubmit={handleFollowUpSubmit}
              className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-2.5 flex flex-col gap-2"
            >
              <div className="flex items-end gap-2">
                <textarea
                  rows={2}
                  value={followUpInput}
                  onChange={(e) => setFollowUpInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  disabled={isSending}
                  placeholder="Prosegui la conversazione... (il messaggio verrà anonimizzato automaticamente prima dell'invio; Invio per spedire, Shift+Invio per andare a capo)"
                  className="flex-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none disabled:opacity-60"
                />
                <button
                  type="submit"
                  disabled={isSending || !followUpInput.trim()}
                  className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors shadow-xs disabled:opacity-50 shrink-0"
                >
                  {isSending ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Invio...</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-4 h-4" />
                      <span>Invia</span>
                    </>
                  )}
                </button>
              </div>
              <div className="flex items-center gap-1.5 text-[10px] text-slate-500 dark:text-slate-400 px-1">
                <ShieldCheck className="w-3 h-3 text-emerald-500 shrink-0" />
                <span>
                  I nuovi messaggi vengono anonimizzati localmente mantenendo gli stessi tag segnaposto dei turni precedenti.
                </span>
              </div>
            </form>
          )}
        </div>

        {/* Footer Info */}
        <div className="px-4 py-2.5 bg-slate-50/80 dark:bg-slate-800/40 border-t border-slate-200/60 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            <span>
              {activeTab === 'restored'
                ? 'I segnaposto anonimi sono stati riconvertiti nei dati originali localmente sul dispositivo.'
                : 'Visualizzazione grezza con etichette placeholder trasmesse al provider AI.'}
            </span>
          </div>

          <div className="flex items-center gap-3">
            {isFullscreen && (
              <button
                type="button"
                onClick={() => setIsFullscreen(false)}
                className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                Esci da Fullscreen
              </button>
            )}
            <button
              type="button"
              onClick={onClear}
              className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 transition-colors"
            >
              Chiudi
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
