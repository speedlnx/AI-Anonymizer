'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  BookOpen,
  Search,
  ShieldCheck,
  ArrowLeft,
  Printer,
  Lock,
  ArrowLeftRight,
  Filter,
  Key,
  History,
  Building2,
  HelpCircle,
  CheckCircle2,
} from 'lucide-react';

interface ManualSection {
  id: string;
  title: string;
  subtitle: string;
  keywords: string;
  icon: React.ReactNode;
  content: React.ReactNode;
}

export default function ManualPage() {
  const [searchQuery, setSearchQuery] = useState('');

  const sections: ManualSection[] = useMemo(
    () => [
      {
        id: 'panoramica',
        title: '1. Panoramica & Garanzia Zero-Leak',
        subtitle: 'Come AI Anonymizer protegge i dati sensibili prima dell’invio all’AI',
        keywords: 'panoramica architettura zero-leak gdpr privacy sicurezza placeholder',
        icon: <ShieldCheck className="w-5 h-5 text-emerald-500" />,
        content: (
          <div className="space-y-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            <p>
              <strong>AI Anonymizer</strong> è un gateway bidirezionale progettato per consentire
              l’uso sicuro di modelli di Intelligenza Artificiale esterni (OpenAI ChatGPT, Anthropic
              Claude) nel pieno rispetto del <strong>GDPR</strong> e degli standard italiani.
            </p>
            <div className="p-4 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs space-y-1.5">
              <div className="font-bold text-emerald-900 dark:text-emerald-200">
                Principio Zero-Leak in 4 fasi:
              </div>
              <ol className="list-decimal list-inside space-y-1 text-emerald-800 dark:text-emerald-300">
                <li>
                  <strong>Analisi Locale:</strong> Il testo inserito nel Box Sinistra viene
                  scansionato nel browser tramite regole matematiche e validatori (es. check
                  carattere Codice Fiscale, MOD-97 IBAN, algoritmo di Luhn per Carte di Credito).
                </li>
                <li>
                  <strong>Sostituzione con Segnaposto:</strong> I dati reali vengono rimpiazzati nel
                  Box Destra da etichette univoche come <code>[CODICE_FISCALE_1]</code>,{' '}
                  <code>[IBAN_1]</code>, <code>[EMAIL_1]</code>.
                </li>
                <li>
                  <strong>Audit Pre-Invio Client & Server:</strong> Prima di chiamare OpenAI o
                  Claude, sia il browser sia il server verificano che nessuna stringa sensibile
                  attiva sia presente nel payload.
                </li>
                <li>
                  <strong>Restituzione Bidirezionale:</strong> Quando l’AI risponde usando i
                  segnaposto, il sistema li riconverte istantaneamente nei valori originali in
                  locale.
                </li>
              </ol>
            </div>
          </div>
        ),
      },
      {
        id: 'accesso',
        title: '2. Accesso, Primo Login & Active Directory',
        subtitle: 'Credenziali iniziali, cambio password obbligatorio e login aziendale AD',
        keywords: 'login accesso primo avvio admin password active directory ldap',
        icon: <Lock className="w-5 h-5 text-indigo-500" />,
        content: (
          <div className="space-y-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            <p>
              L’accesso all’applicazione richiede autenticazione. Sono supportate due modalità:
            </p>
            <ul className="list-disc list-inside space-y-1.5 text-xs">
              <li>
                <strong>Account Locale:</strong> Utenti creati direttamente nel pannello{' '}
                <em>Backend / Admin</em>. Al primo avvio è disponibile l’utente amministratore{' '}
                <code>admin</code> (password predefinita <code>Admin123!</code> se non
                personalizzata via variabile d’ambiente <code>INITIAL_ADMIN_PASSWORD</code>).
              </li>
              <li>
                <strong>Active Directory / LDAP Windows:</strong> Se configurato
                dall’amministratore, è possibile accedere con il proprio account aziendale (es.{' '}
                <code>mario.rossi</code> o <code>mario.rossi@azienda.local</code>).
              </li>
            </ul>
            <p className="text-xs p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-amber-900 dark:text-amber-200">
              <strong>Consiglio di sicurezza:</strong> al primo login con l’account{' '}
              <code>admin</code> predefinito, accedi a <strong>Backend → Il mio Account</strong> e
              cambia subito la password.
            </p>
          </div>
        ),
      },
      {
        id: 'editor',
        title: '3. Editor Bidirezionale & Risposta AI',
        subtitle: 'Utilizzo dei due box affiancati, mascheratura a schermo e copia sicura',
        keywords: 'editor box sinistra destra copia maschera de-anonimizza markdown',
        icon: <ArrowLeftRight className="w-5 h-5 text-teal-500" />,
        content: (
          <div className="space-y-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            <ul className="space-y-2 text-xs">
              <li>
                <strong>Box Sinistra (Originale):</strong> Incolla o scrivi il testo contenente i
                dati sensibili. Il pulsante <em>Maschera Dati a Schermo</em> sfoca visivamente il
                testo per proteggerlo da sguardi indiscreti (passando il mouse torna nitido).
              </li>
              <li>
                <strong>Box Destra (Anonimizzato):</strong> Viene aggiornato in tempo reale con i
                tag segnaposto. Puoi copiarlo con il tasto <strong>Copia</strong> (funziona sia su
                HTTPS che su HTTP/IP locale) oppure inviarlo direttamente all’AI con{' '}
                <strong>Invia Anonimizzato ad AI & Ripristina Risposta</strong>.
              </li>
              <li>
                <strong>Riconversione Inversa:</strong> Se hai usato un’altra chat AI esterna
                incollando il testo anonimizzato, puoi incollare la risposta ottenuta nel Box Destra
                e premere <em>Riconverti Inverso (De-anonimizza)</em> per riottenere i dati reali
                nel Box Sinistra.
              </li>
              <li>
                <strong>Viewer Risposta AI:</strong> Supporta la vista{' '}
                <em>Ripristinata (Dati Reali)</em>, la vista <em>Grezza AI (Anonimizzata)</em>, la
                formattazione Markdown e la lettura a schermo intero.
              </li>
            </ul>
          </div>
        ),
      },
      {
        id: 'categorie',
        title: '4. Esclusione Categorie, Registro Etichette & Stringhe Custom',
        subtitle: 'Come escludere intere tipologie di dati globalmente o singole occorrenze',
        keywords: 'categorie escludi globale telefoni carte registro etichette toggle custom stringhe',
        icon: <Filter className="w-5 h-5 text-amber-500" />,
        content: (
          <div className="space-y-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            <p className="text-xs">
              Hai tre livelli di controllo granulare su ciò che viene anonimizzato:
            </p>
            <ul className="list-disc list-inside space-y-1.5 text-xs">
              <li>
                <strong>Esclusione Globale di Categoria (es. Numeri Telefonici, Carte di Credito):</strong>{' '}
                Tramite il pulsante <strong>Categorie</strong> nell’header (o dalla scheda{' '}
                <em>Categorie Globali</em> nel Backend Admin), l’amministratore può escludere
                intere categorie per tutti gli utenti. Gli utenti standard vedono le esclusioni
                globali bloccate e possono eventualmente aggiungere esclusioni temporanee per la
                propria sessione.
              </li>
              <li>
                <strong>Registro Etichette & Corrispondenze Bidirezionali:</strong> Sotto l’editor,
                puoi disattivare il singolo interruttore di stato di una specifica occorrenza (es.
                un singolo numero di telefono che vuoi lasciare visibile mantenendo anonimizzati gli
                altri).
              </li>
              <li>
                <strong>Stringhe Personalizzate:</strong> Consente di definire nomi propri, codici
                commessa, nomi aziende o espressioni regolari (Regex) specifiche, che verranno
                anonimizzate come <code>[CUSTOM_X]</code>.
              </li>
            </ul>
          </div>
        ),
      },
      {
        id: 'api-keys',
        title: '5. Configurazione AI & Chiavi API (Globali vs Account)',
        subtitle: 'Priorità delle chiavi, sicurezza lato server e scelta della sorgente',
        keywords: 'api key openai anthropic claude globale personale account token cache',
        icon: <Key className="w-5 h-5 text-blue-500" />,
        content: (
          <div className="space-y-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            <p className="text-xs">
              Le chiavi API OpenAI e Anthropic non vengono più esposte in chiaro nel browser: vengono
              cifrate sul server con algoritmo <strong>AES-256-GCM</strong>.
            </p>
            <ul className="list-disc list-inside space-y-1.5 text-xs">
              <li>
                <strong>Chiavi Globali Aziendali:</strong> Configurate dall’amministratore in{' '}
                <em>Backend → Chiavi AI Globali</em>. Consentono a tutti gli utenti aziendali di
                utilizzare i modelli AI senza dover inserire chiavi proprie.
              </li>
              <li>
                <strong>Chiavi Personali per Account:</strong> Ogni utente (se consentito dalle
                policy globali) può salvare la propria API key OpenAI/Anthropic in{' '}
                <em>Backend → Chiavi AI Account</em> o direttamente dal modale{' '}
                <em>Configurazione AI</em>.
              </li>
              <li>
                <strong>Ordine di Priorità (Modalità Automatica):</strong> Chiave Personale dell’account
                → Chiave Globale Aziendale → Chiave Manuale temporanea. Dal modale AI è comunque
                possibile forzare l’uso della chiave Globale o Personale.
              </li>
            </ul>
          </div>
        ),
      },
      {
        id: 'history',
        title: '6. Cronologia Conversazioni (Attivazione dal Backend)',
        subtitle: 'Come abilitare il salvataggio cifrato dello storico e ricaricare vecchi prompt',
        keywords: 'cronologia history conversazioni backend salva ricarica',
        icon: <History className="w-5 h-5 text-purple-500" />,
        content: (
          <div className="space-y-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            <p className="text-xs">
              Per impostazione predefinita (privacy-by-default), nessuna conversazione viene
              memorizzata su disco.
            </p>
            <ol className="list-decimal list-inside space-y-1.5 text-xs">
              <li>
                Accedi a <strong>Backend → Cronologia</strong> (o clicca su <em>Cronologia</em>{' '}
                nella barra superiore).
              </li>
              <li>
                Attiva l’interruttore{' '}
                <strong>“Salva automaticamente la cronologia delle mie conversazioni”</strong>.
              </li>
              <li>
                Da quel momento, ogni invio verso l’AI (incluso il Simulatore) salverà nello
                storico personale del tuo account il prompt originale (cifrato AES-256-GCM), il
                prompt anonimizzato, la risposta AI e i token consumati.
              </li>
              <li>
                Ogni utente vede esclusivamente le proprie conversazioni e può consultarle,
                ricaricarle nell’editor o eliminarle in qualsiasi momento.
              </li>
            </ol>
          </div>
        ),
      },
      {
        id: 'admin-ldap',
        title: '7. Pannello Admin: Utenti & Configurazione Windows AD / LDAP',
        subtitle: 'Guida passo-passo per collegare Microsoft Active Directory',
        keywords: 'admin utenti active directory windows ldap ldaps bind dn base dn filter gruppi',
        icon: <Building2 className="w-5 h-5 text-rose-500" />,
        content: (
          <div className="space-y-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            <p className="text-xs">
              Dalla sezione <strong>Backend → Active Directory / LDAP</strong> gli amministratori
              possono integrare il Domain Controller Windows aziendale:
            </p>
            <div className="p-3.5 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 font-mono text-[11px] space-y-1.5 overflow-x-auto">
              <div>
                <strong>URL Server:</strong> ldaps://dc01.azienda.local:636 (oppure
                ldap://dc01.azienda.local:389)
              </div>
              <div>
                <strong>Base DN:</strong> DC=azienda,DC=local (oppure OU=Utenti,DC=azienda,DC=local)
              </div>
              <div>
                <strong>Bind DN (Account di servizio in sola lettura):</strong>{' '}
                CN=svc_anonymizer,OU=ServiceAccounts,DC=azienda,DC=local
              </div>
              <div>
                <strong>Filtro ricerca utenti AD:</strong>{' '}
                {'(&(objectClass=user)(objectCategory=person)(|(sAMAccountName={{username}})(userPrincipalName={{username}})(mail={{username}})))'}
              </div>
              <div>
                <strong>Gruppo Admin AD (opzionale):</strong>{' '}
                CN=AI-Anonymizer-Admins,OU=Gruppi,DC=azienda,DC=local
              </div>
              <div>
                <strong>Gruppo Utenti Autorizzati (opzionale):</strong>{' '}
                CN=AI-Anonymizer-Users,OU=Gruppi,DC=azienda,DC=local
              </div>
            </div>
            <ul className="list-disc list-inside space-y-1 text-xs">
              <li>
                Se lasci vuoto il <em>Bind DN</em>, il sistema usa la modalità{' '}
                <strong>Direct Bind</strong> combinando lo username con il{' '}
                <em>Dominio Default UPN</em> (es. <code>azienda.local</code> →{' '}
                <code>mario.rossi@azienda.local</code>).
              </li>
              <li>
                Usa i pulsanti <strong>Test Connessione LDAP</strong> e{' '}
                <strong>Test Login Utente AD</strong> prima di attivare l’integrazione per
                verificare firewall, certificati LDAPS e mappatura gruppi.
              </li>
            </ul>
          </div>
        ),
      },
      {
        id: 'faq',
        title: '8. FAQ & Risoluzione Problemi',
        subtitle: 'Domande frequenti su copie appunti, certificati LDAPS e blocchi Zero-Leak',
        keywords: 'faq problemi errore copia appunti certificato ssl self-signed zero-leak blocco',
        icon: <HelpCircle className="w-5 h-5 text-cyan-500" />,
        content: (
          <div className="space-y-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            <div>
              <strong className="text-slate-900 dark:text-white block">
                • Perché ricevo “BLOCCO DI SICUREZZA ZERO-LEAK” prima dell’invio all’AI?
              </strong>
              Significa che nel Box Destra è ancora presente in chiaro un valore sensibile attivo
              (ad esempio perché hai modificato manualmente il box anonimizzato reinserendo il dato o
              hai ripetuto un valore non sostituito). Premi <em>Rianalizza & Anonimizza</em> prima
              di inviare.
            </div>
            <div>
              <strong className="text-slate-900 dark:text-white block">
                • Il server Active Directory usa LDAPS con certificato interno self-signed:
              </strong>
              Nella sezione LDAP del Backend Admin puoi disattivare temporaneamente l’opzione{' '}
              <em>Verifica stretta certificato TLS</em> se la CA interna non è installata sul
              server Node.js (in produzione si consiglia di installare la CA aziendale tramite{' '}
              <code>NODE_EXTRA_CA_CERTS</code>).
            </div>
            <div>
              <strong className="text-slate-900 dark:text-white block">
                • Come cambio i modelli AI disponibili o risolvo un errore API Key?
              </strong>
              Verifica in <em>Configurazione AI</em> quale sorgente chiave è selezionata
              (Automatica, Globale o Personale). Se usi una chiave aziendale globale ma non
              funziona, controlla con l’amministratore il credito residuo sul provider.
            </div>
          </div>
        ),
      },
    ],
    []
  );

  const filteredSections = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sections;
    return sections.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.subtitle.toLowerCase().includes(q) ||
        s.keywords.toLowerCase().includes(q)
    );
  }, [sections, searchQuery]);

  return (
    <div className="min-h-screen bg-slate-100/70 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Top Bar */}
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md sticky top-0 z-30 print:hidden">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-600 to-blue-500 flex items-center justify-center text-white shadow-sm">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900 dark:text-white">
                Manuale Utente Online — AI Anonymizer
              </h1>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Guida operativa completa: Anonimizzazione, Backend, Active Directory & Privacy
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Stampa / PDF</span>
            </button>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Torna all’Editor</span>
            </Link>
          </div>
        </div>
      </header>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Sidebar TOC */}
        <aside className="lg:col-span-1 space-y-4 print:hidden">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs sticky top-20 space-y-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cerca nel manuale..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <nav className="space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-2 pb-1">
                Indice degli argomenti
              </div>
              {sections.map((s) => (
                <a
                  key={s.id}
                  href={`#${s.id}`}
                  className="block px-2.5 py-1.5 rounded-lg text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
                >
                  {s.title}
                </a>
              ))}
            </nav>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span>Standard IT & GDPR Ready</span>
            </div>
          </div>
        </aside>

        {/* Manual Content */}
        <main className="lg:col-span-3 space-y-5">
          {filteredSections.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500">
              Nessun argomento trovato per “{searchQuery}”.
            </div>
          ) : (
            filteredSections.map((section) => (
              <section
                key={section.id}
                id={section.id}
                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xs scroll-mt-20 space-y-3"
              >
                <div className="flex items-start gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                  <div className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                    {section.icon}
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-900 dark:text-white">
                      {section.title}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{section.subtitle}</p>
                  </div>
                </div>
                {section.content}
              </section>
            ))
          )}
        </main>
      </div>
    </div>
  );
}
