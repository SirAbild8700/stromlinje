/** API som Electron-preload stiller til rådighed på window.stromlinje. */
export interface FileResult {
  path: string;
  name: string;
  content: string;
}

export interface StromlinjeBridge {
  openProject(): Promise<FileResult | null>;
  readProject(path: string): Promise<FileResult | null>;
  saveProject(args: { path: string | null; content: string; suggestedName: string }): Promise<{ path: string; name: string } | null>;
  openUnderlay(): Promise<{ name: string; ext: string; data: Uint8Array } | null>;
  saveText(args: { content: string; suggestedName: string; ext: string }): Promise<string | null>;
  saveImage(args: { dataUrl: string; suggestedName: string }): Promise<string | null>;
  exportPdf(args: { suggestedName: string; pageSize: 'A4' | 'A3'; landscape: boolean }): Promise<string | null>;
  writeRecovery(content: string): Promise<void>;
  readRecovery(): Promise<{ content: string; savedAt: string } | null>;
  clearRecovery(): Promise<void>;
  getInitialFile(): Promise<string | null>;
  onOpenFile(cb: (path: string) => void): void;
  onCloseRequest(cb: () => void): void;
  confirmClose(): void;
  getVersion(): Promise<string>;
  openExternal(url: string): Promise<void>;
  readPricebook(): Promise<string | null>;
  writePricebook(content: string): Promise<void>;
  readCatalog(): Promise<string | null>;
  writeCatalog(content: string): Promise<void>;
  openDataFile(): Promise<{ name: string; ext: string; data: Uint8Array } | null>;
}

declare global {
  interface Window {
    stromlinje?: StromlinjeBridge;
  }
}
