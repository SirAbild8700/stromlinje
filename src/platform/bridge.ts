/** API som Electron-preload stiller til rådighed på window.stromlinje. */
export interface FileResult {
  path: string;
  name: string;
  content: string;
}

export interface DataInfo {
  /** Datamappen, der bruges nu. */
  dir: string;
  defaultDir: string;
  isDefault: boolean;
  /** Fx hvis den valgte mappe ikke kunne nås ved start. */
  warning: string;
  files: { name: string; size: number; modified: string }[];
  /** Nyeste først. Navnet er ÅÅÅÅ-MM-DD (dagens) eller ÅÅÅÅ-MM-DD TT.MM.SS tekst (ekstra). */
  backups: { name: string; files: string[] }[];
}

export interface StromlinjeBridge {
  openProject(): Promise<FileResult | null>;
  readProject(path: string): Promise<FileResult | null>;
  /** `backupOf`: overskrives netop den fil, kopieres den først til Mine data\\Backup\\Projekter med `backupLabel` i navnet (v0.27). */
  saveProject(args: { path: string | null; content: string; suggestedName: string; backupOf?: string; backupLabel?: string }): Promise<{ path: string; name: string; backup?: string | null } | null>;
  openUnderlay(): Promise<{ name: string; ext: string; data: Uint8Array } | null>;
  saveText(args: { content: string; suggestedName: string; ext: string }): Promise<string | null>;
  saveImage(args: { dataUrl: string; suggestedName: string }): Promise<string | null>;
  exportPdf(args: { suggestedName: string; pageSize: 'A4' | 'A3'; landscape: boolean }): Promise<string | null>;
  /** Samlet PDF-mappe (v0.29): gem-dialog, dele én ad gangen (giver antal sider), saml og åbn. */
  folderStart(args: { suggestedName: string }): Promise<string | null>;
  folderPart(args: { pageSize: 'A4' | 'A3'; landscape: boolean; cover?: boolean }): Promise<number>;
  folderFinish(args: { footer: string; numbering: boolean; open?: boolean }): Promise<{ filePath: string; pages: number }>;
  folderCancel(): Promise<void>;
  writeRecovery(content: string): Promise<void>;
  readRecovery(): Promise<{ content: string; savedAt: string } | null>;
  clearRecovery(): Promise<void>;
  getInitialFile(): Promise<string | null>;
  onOpenFile(cb: (path: string) => void): void;
  onCloseRequest(cb: () => void): void;
  confirmClose(): void;
  getVersion(): Promise<string>;
  openExternal(url: string): Promise<void>;
  /** Mine data (v0.22): navngivne datafiler i datamappen. */
  readData(name: string): Promise<string | null>;
  readDataSync(name: string): string | null;
  writeData(name: string, content: string): Promise<void>;
  dataInfo(): Promise<DataInfo>;
  openDataFolder(sub?: 'backup' | 'projekter'): Promise<void>;
  chooseDataFolder(): Promise<string | null>;
  setDataFolder(dir: string | null): Promise<DataInfo>;
  backupData(label: string): Promise<string | null>;
  readBackup(name: string): Promise<Record<string, string> | null>;
  /** Læg en datafil, der ikke bruges længere, til side (`<navn>.flyttet.json`). */
  retireData(name: string): Promise<void>;
  openDataBundle(): Promise<{ name: string; content: string } | null>;
  openDataFile(): Promise<{ name: string; ext: string; data: Uint8Array } | null>;
  /** Automatiske priser (v0.34): hent en offentlig side i et skjult vindue (ét pr. butik) og giv et øjebliksbillede. */
  pricePage(url: string, slot: string): Promise<import('../prices/scrape').PageSnapshot>;
  /** Hent tekst (robots.txt) med samme User-Agent. */
  priceText(url: string): Promise<{ status: number; text: string; error?: string }>;
  /** Luk de skjulte vinduer (alle eller én butiks). */
  priceDone(slot?: string): Promise<void>;
  /** Fejllog (v0.35.1): tilføj en fejl til Fejllog.txt i Mine data. */
  logError(text: string): Promise<void>;
  /** Vinduets zoom (Vis → Størrelse, v0.37). */
  setZoom?(factor: number): void;
  /** Lyst/mørkt vindue: titellinje, dialoger og baggrund (Vis → Tema, v0.39). */
  setTheme?(theme: 'light' | 'dark' | 'system'): void;
  /** Vis Fejllog.txt i Stifinder. */
  openErrorLog(): Promise<void>;
}

declare global {
  interface Window {
    stromlinje?: StromlinjeBridge;
  }
}
