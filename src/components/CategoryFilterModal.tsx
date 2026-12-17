'use client';

import React, { useState } from 'react';
import {
  X,
  Filter,
  ShieldAlert,
  ShieldCheck,
  RotateCcw,
  Check,
} from 'lucide-react';
import { EntityType } from '@/lib/anonymizer/types';
import { ENTITY_CATEGORIES } from '@/lib/anonymizer/categories';

interface CategoryFilterModalProps {
  isOpen: boolean;
  onClose: () => void;
  excludedCategories: EntityType[];
  onSaveExcludedCategories: (nextExcluded: EntityType[]) => Promise<void>;
}

export function CategoryFilterModal({
  isOpen,
  onClose,
  excludedCategories,
  onSaveExcludedCategories,
}: CategoryFilterModalProps) {
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  if (!isOpen) return null;

  const isExcluded = (t: EntityType) => excludedCategories.includes(t);

  const handleToggle = async (type: EntityType) => {
    setFeedback(null);
    const next = isExcluded(type)
      ? excludedCategories.filter((c) => c !== type)
      : [...excludedCategories, type];
    setSaving(true);
    try {
      await onSaveExcludedCategories(next);
      setFeedback('Preferenze di esclusione salvate sul tuo account.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetAll = async () => {
    setFeedback(null);
    setSaving(true);
    try {
      await onSaveExcludedCategories([]);
      setFeedback('Tutte le categorie sono ora attive sul tuo account.');
    } finally {
      setSaving(false);
    }
  };

  const totalExcludedCount = excludedCategories.length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
      <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-2xl w-full border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 rounded-xl">
              <Filter className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Categorie di Etichette & Esclusioni Personali
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Scegli quali categorie escludere dall’anonimizzazione per il tuo account.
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

        {/* Info Banner */}
        <div className="px-6 pt-4 space-y-2">
          <div className="p-3 rounded-xl border text-xs flex items-start gap-2 bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
            <div>
              <strong>Attenzione:</strong> escludere una categoria fa sì che quei dati (es.{' '}
              <em>Numero Telefonico</em> o <em>Carta di Credito</em>) non vengano rilevati né
              sostituiti dai placeholder e restino quindi in chiaro nel box anonimizzato.
            </div>
          </div>

          {feedback && (
            <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-1.5">
              <Check className="w-4 h-4 shrink-0" />
              <span>{feedback}</span>
            </div>
          )}
        </div>

        {/* Categories Grid */}
        <div className="p-6 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2.5 flex-1">
          {ENTITY_CATEGORIES.map((cat) => {
            const excluded = isExcluded(cat.type);
            const active = !excluded;

            return (
              <button
                key={cat.type}
                type="button"
                disabled={saving}
                onClick={() => handleToggle(cat.type)}
                className={`text-left p-3 rounded-2xl border transition-all flex items-start justify-between gap-3 cursor-pointer ${
                  active
                    ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/30 dark:bg-emerald-950/15 hover:bg-emerald-50/60 dark:hover:bg-emerald-950/30'
                    : 'border-amber-300 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/25'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      {cat.label}
                    </span>
                    {excluded && (
                      <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase rounded bg-amber-200/80 dark:bg-amber-900 text-amber-900 dark:text-amber-200">
                        Esclusa
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                    {cat.description}
                  </p>
                  <code className="text-[10px] font-mono text-slate-400 dark:text-slate-500 mt-1 block truncate">
                    Es: {cat.example}
                  </code>
                </div>

                <div
                  className={`shrink-0 mt-0.5 w-9 h-5 rounded-full transition-colors p-0.5 flex items-center ${
                    active
                      ? 'bg-emerald-500 justify-end'
                      : 'bg-slate-300 dark:bg-slate-700 justify-start'
                  }`}
                >
                  <span className="w-4 h-4 rounded-full bg-white shadow-xs" />
                </div>
              </button>
            );
          })}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
            <span className="inline-flex items-center gap-1 font-medium">
              <ShieldCheck className="w-4 h-4 text-emerald-500" />
              {ENTITY_CATEGORIES.length - totalExcludedCount}/{ENTITY_CATEGORIES.length} attive
            </span>
            {totalExcludedCount > 0 && (
              <button
                type="button"
                disabled={saving}
                onClick={handleResetAll}
                className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 hover:underline font-medium"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Riattiva Tutte</span>
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-slate-900 text-white dark:bg-white dark:text-slate-900 rounded-xl text-xs font-bold hover:opacity-90 transition-opacity"
          >
            Chiudi
          </button>
        </div>
      </div>
    </div>
  );
}
