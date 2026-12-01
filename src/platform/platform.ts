import type { FileResult } from './bridge';

/**
 * Platformlag: i Electron bruges rigtige fil-dialoger; i en almindelig browser
 * (bruges til udvikling og test) bruges upload/download.
 */
export const isElectron = typeof window !== 'undefined' && !!window.stromlinje;

const RECOVERY_KEY = 'stromlinje.recovery';
const PRICEBOOK_KEY = 'stromlinje.prisbog.v1';
const CATALOG_KEY = 'stromlinje.katalog.v1';

function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}

function download(name: string, content: string, type = 'application/json') {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const platform = {
  async openProject(): Promise<FileResult | null> {
    if (window.stromlinje) return window.stromlinje.openProject();
    const f = await pickFile('.strl,.json');
    if (!f) return null;
    return { path: f.name, name: f.name, content: await f.text() };
  },

  async readProject(path: string): Promise<FileResult | null> {
    if (window.stromlinje) return window.stromlinje.readProject(path);
    return null;
  },

  async saveProject(path: string | null, content: string, suggestedName: string): Promise<{ path: string; name: string } | null> {
    if (window.stromlinje) return window.stromlinje.saveProject({ path, content, suggestedName });
    const name = suggestedName.endsWith('.strl') ? suggestedName : suggestedName + '.strl';
    download(name, content);
    return { path: name, name };
  },

  async openUnderlay(): Promise<{ name: string; ext: string; data: Uint8Array } | null> {
    if (window.stromlinje) return window.stromlinje.openUnderlay();
    const f = await pickFile('.pdf,.png,.jpg,.jpeg,.webp,.gif,.bmp');
    if (!f) return null;
    const ext = (f.name.split('.').pop() ?? '').toLowerCase();
    return { name: f.name, ext, data: new Uint8Array(await f.arrayBuffer()) };
  },

  async exportPdf(suggestedName: string, pageSize: 'A4' | 'A3', landscape: boolean): Promise<string | null> {
    if (window.stromlinje) return window.stromlinje.exportPdf({ suggestedName, pageSize, landscape });
    window.print();
    return 'print';
  },

  async saveText(content: string, suggestedName: string, ext: string): Promise<string | null> {
    if (window.stromlinje) return window.stromlinje.saveText({ content, suggestedName, ext });
    download(`${suggestedName}.${ext}`, content, ext === 'csv' ? 'text/csv;charset=utf-8' : 'text/plain;charset=utf-8');
    return suggestedName;
  },

  async saveImage(dataUrl: string, suggestedName: string): Promise<string | null> {
    if (window.stromlinje) return window.stromlinje.saveImage({ dataUrl, suggestedName });
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = suggestedName + '.png';
    a.click();
    return a.download;
  },

  async writeRecovery(content: string) {
    if (window.stromlinje) return window.stromlinje.writeRecovery(content);
    try {
      localStorage.setItem(RECOVERY_KEY, JSON.stringify({ content, savedAt: new Date().toISOString() }));
    } catch {
      /* fuld eller blokeret – ignorer */
    }
  },

  async readRecovery(): Promise<{ content: string; savedAt: string } | null> {
    if (window.stromlinje) return window.stromlinje.readRecovery();
    try {
      const raw = localStorage.getItem(RECOVERY_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },

  async clearRecovery() {
    if (window.stromlinje) return window.stromlinje.clearRecovery();
    try {
      localStorage.removeItem(RECOVERY_KEY);
    } catch {
      /* ignorer */
    }
  },

  async getInitialFile(): Promise<string | null> {
    return window.stromlinje ? window.stromlinje.getInitialFile() : null;
  },

  async getVersion(): Promise<string> {
    return window.stromlinje ? window.stromlinje.getVersion() : 'udvikling';
  },

  /** Den fælles prisbog (fil i programmets datamappe; i browser: localStorage). */
  async readPricebook(): Promise<string | null> {
    if (window.stromlinje) return window.stromlinje.readPricebook();
    try {
      return localStorage.getItem(PRICEBOOK_KEY);
    } catch {
      return null;
    }
  },

  async writePricebook(content: string): Promise<void> {
    if (window.stromlinje) return window.stromlinje.writePricebook(content);
    try {
      localStorage.setItem(PRICEBOOK_KEY, content);
    } catch {
      /* fuld eller blokeret */
    }
  },

  /** Varekataloget (fil i programmets datamappe; i browser: localStorage). */
  async readCatalog(): Promise<string | null> {
    if (window.stromlinje?.readCatalog) return window.stromlinje.readCatalog();
    try {
      return localStorage.getItem(CATALOG_KEY);
    } catch {
      return null;
    }
  },

  async writeCatalog(content: string): Promise<void> {
    if (window.stromlinje?.writeCatalog) return window.stromlinje.writeCatalog(content);
    try {
      localStorage.setItem(CATALOG_KEY, content);
    } catch {
      /* fuld eller blokeret */
    }
  },

  /** Vælg en prisfil (CSV/Excel). */
  async openDataFile(): Promise<{ name: string; ext: string; data: Uint8Array } | null> {
    if (window.stromlinje) return window.stromlinje.openDataFile();
    const f = await pickFile('.csv,.txt,.xlsx,.tsv');
    if (!f) return null;
    const ext = (f.name.split('.').pop() ?? '').toLowerCase();
    return { name: f.name, ext, data: new Uint8Array(await f.arrayBuffer()) };
  },

  async openExternal(url: string) {
    if (window.stromlinje) return window.stromlinje.openExternal(url);
    window.open(url, '_blank', 'noopener');
  },
};
