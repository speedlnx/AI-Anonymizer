/**
 * Utility per la copia affidabile negli appunti (clipboard).
 * Supporta contesti sicuri (HTTPS/localhost via Clipboard API)
 * e include fallback robusto con document.execCommand per contesti HTTP (es. accesso via IP su rete locale o server PM2).
 */
export async function copyToClipboard(text: string): Promise<boolean> {
  if (!text) return false;

  // 1. Prova prima con la moderna Clipboard API se disponibile
  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === 'function'
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (err) {
      console.warn('navigator.clipboard.writeText non disponibile o fallito, utilizzo fallback:', err);
    }
  }

  // 2. Fallback per contesti HTTP o browser/webview con restrizioni
  try {
    if (typeof document !== 'undefined') {
      const textArea = document.createElement('textarea');
      textArea.value = text;
      // Previene scroll o salti visivi della viewport
      textArea.style.position = 'fixed';
      textArea.style.top = '0';
      textArea.style.left = '-9999px';
      textArea.style.width = '2em';
      textArea.style.height = '2em';
      textArea.style.padding = '0';
      textArea.style.border = 'none';
      textArea.style.outline = 'none';
      textArea.style.boxShadow = 'none';
      textArea.style.background = 'transparent';
      textArea.setAttribute('readonly', '');

      document.body.appendChild(textArea);
      textArea.focus();
      textArea.select();
      textArea.setSelectionRange(0, text.length);

      const successful = document.execCommand('copy');
      document.body.removeChild(textArea);
      return successful;
    }
  } catch (err) {
    console.error('Fallback execCommand copy fallito:', err);
  }

  return false;
}
