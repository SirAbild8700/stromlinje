import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, protocol, shell } from 'electron';
import fsSync, { promises as fs } from 'node:fs';
import path from 'node:path';
import { mergePdfs, pageCount } from './pdfMerge';
import { closeSlot, fetchText, snapshotPage } from './pageFetch';

const isDev = !!process.env.VITE_DEV_SERVER_URL;

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.ico': 'image/x-icon',
};
const distDir = path.join(__dirname, '..', 'dist');

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

// Programnavnet indeholder "ø", som ikke må stå i HTTP-headere (User-Agent).
// Uden denne rettelse fejler indlæsning af programmets egne filer.
app.userAgentFallback = app.userAgentFallback.replace(/[^\x20-\x7e]/g, 'o');

let mainWindow: BrowserWindow | null = null;
let allowClose = false;
let pendingOpenFile: string | null = findFileArg(process.argv);

function findFileArg(argv: string[]): string | null {
  const f = argv.slice(1).find((a) => a.toLowerCase().endsWith('.strl'));
  return f ? path.resolve(f) : null;
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => {
    const f = findFileArg(argv);
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
      if (f) mainWindow.webContents.send('app:open-file', f);
    }
  });
}

// --- Tema (v0.39): valget huskes også her, så vinduet åbner i den rigtige farve --------------------------
type Theme = 'light' | 'dark' | 'system';
const isTheme = (t: unknown): t is Theme => t === 'light' || t === 'dark' || t === 'system';
/** Vinduets baggrund = `--bg` i styles/base.css. */
const windowColor = () => (nativeTheme.shouldUseDarkColors ? '#14171b' : '#f4f5f7');
ipcMain.on('app:theme', (_e, theme: unknown) => {
  if (!isTheme(theme)) return;
  nativeTheme.themeSource = theme;
  const s = readSettings();
  if ((s.theme ?? 'light') !== theme) {
    try {
      writeSettings({ ...s, theme });
    } catch {
      /* ikke vigtigt: temaet sættes igen, når programmet er åbnet */
    }
  }
});
/** Under udskrift er vinduets baggrund hvid (sidemargener males med den). */
let printing = false;
nativeTheme.on('updated', () => {
  if (!printing) mainWindow?.setBackgroundColor(windowColor());
});

function createWindow() {
  const theme = readSettings().theme;
  nativeTheme.themeSource = isTheme(theme) ? theme : 'light';
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    title: 'Strømlinje',
    backgroundColor: windowColor(),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  mainWindow.once('ready-to-show', () => {
    mainWindow?.maximize();
    mainWindow?.show();
  });

  if (isDev) mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL!);
  else mainWindow.loadURL('app://bundle/index.html');

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('app://') && !(isDev && url.startsWith(process.env.VITE_DEV_SERVER_URL!))) e.preventDefault();
  });
  mainWindow.webContents.on('before-input-event', (_e, input) => {
    if (input.type === 'keyDown' && input.key === 'F12') mainWindow?.webContents.toggleDevTools();
  });

  if (process.argv.includes('--selftest')) {
    // Røgtest: starter programmet, tjekker at brugerfladen er tegnet, og lukker.
    const errors: string[] = [];
    mainWindow.webContents.on('console-message', (e: any) => {
      const level = e.level ?? e;
      if (level === 'error' || level === 3) errors.push(String(e.message ?? ''));
    });
    mainWindow.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        const ui = await mainWindow!.webContents.executeJavaScript(
          "!!document.querySelector('[data-testid=canvas]') && document.querySelectorAll('.palette-item').length > 10",
        );
        // Vis → Størrelse (v0.37): stor forstørrer vinduet, og normal sætter det tilbage.
        const zoomed = await mainWindow!.webContents.executeJavaScript(
          "(async () => { const w = innerWidth, wait = () => new Promise((r) => setTimeout(r, 400)); window.stromlinje.setZoom(1.2); await wait(); const big = innerWidth; window.stromlinje.setZoom(1); await wait(); return Math.abs(big - w / 1.2) < 3 && innerWidth === w; })()",
        );
        // Automatiske priser (v0.34): det skjulte vindue kan hente en side og læse varedata.
        const page =
          '<html><head><title>Test</title><script type="application/ld+json">{"@type":"Product","name":"Test","offers":{"price":"99.95"}}</script></head>' +
          '<body><a href="https://example.com/p/vare-123456">Vare</a> EAN 5703302460016</body></html>';
        const snap = await snapshotPage('data:text/html;charset=utf-8,' + encodeURIComponent(page), 'selftest', true);
        closeSlot();
        const prices = snap.jsonld.some((j) => j.includes('99.95')) && snap.links.length === 1 && snap.text.includes('5703302460016');
        if (!prices) errors.push('prischeck: ' + JSON.stringify(snap).slice(0, 300));
        if (!zoomed) errors.push('størrelse: vinduets zoom blev ikke ændret');
        const ok = ui && prices && zoomed;
        console.log(JSON.stringify({ selftest: ok ? 'ok' : 'fejl', errors }));
        app.exit(ok ? 0 : 1);
      }, 4000);
    });
  }

  // Stopper vinduets proces (nedbrud, for lidt hukommelse …), skrives det i fejlloggen, og vinduet startes igen.
  // Ellers står vinduet tomt og kan ikke lukkes, fordi lukningen venter på svar fra det (v0.35.1).
  mainWindow.webContents.on('render-process-gone', (_e, details) => {
    void appendErrorLog(`${logHead('Vinduet stoppede')}\nÅrsag: ${details.reason} (kode ${details.exitCode})`);
    if (details.reason === 'clean-exit' || allowClose || !mainWindow || mainWindow.isDestroyed()) return;
    void dialog
      .showMessageBox(mainWindow, {
        type: 'error',
        title: 'Strømlinje',
        message: 'Programmet stødte på en fejl og starter igen.',
        detail: 'Du får tilbudt at gendanne det, du ikke havde gemt. Fejlen er skrevet i Fejllog.txt i mappen Mine data.',
        buttons: ['OK'],
      })
      .then(() => {
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.reload();
      });
  });
  mainWindow.on('unresponsive', () => void appendErrorLog(`${logHead('Vinduet svarer ikke')}\nProgrammet har ikke svaret i nogle sekunder.`));

  mainWindow.on('close', (e) => {
    if (allowClose) return;
    e.preventDefault();
    mainWindow?.webContents.send('app:close-request');
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
    // De skjulte prisvinduer må ikke holde programmet i live.
    closeSlot();
  });
}

app.whenReady().then(() => {
  protocol.handle('app', async (req) => {
    const url = new URL(req.url);
    const rel = decodeURIComponent(url.pathname).replace(/^\/+/, '') || 'index.html';
    const filePath = path.normalize(path.join(distDir, rel));
    if (!filePath.startsWith(distDir + path.sep)) return new Response('Ikke tilladt', { status: 403 });
    try {
      const data = await fs.readFile(filePath);
      const type = MIME[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream';
      return new Response(data, { status: 200, headers: { 'content-type': type } });
    } catch {
      return new Response('Ikke fundet', { status: 404 });
    }
  });
  Menu.setApplicationMenu(null);
  initDataDir();
  createWindow();
});

app.on('window-all-closed', () => app.quit());

// --- IPC ------------------------------------------------------------------

const projectFilters = [{ name: 'Strømlinje-projekt', extensions: ['strl'] }];

async function readProjectFile(p: string) {
  try {
    const content = await fs.readFile(p, 'utf8');
    return { path: p, name: path.basename(p), content };
  } catch {
    return null;
  }
}

ipcMain.handle('project:open', async () => {
  const r = await dialog.showOpenDialog(mainWindow!, {
    title: 'Åbn projekt',
    filters: [...projectFilters, { name: 'Alle filer', extensions: ['*'] }],
    properties: ['openFile'],
  });
  if (r.canceled || r.filePaths.length === 0) return null;
  return readProjectFile(r.filePaths[0]);
});

ipcMain.handle('project:read', async (_e, p: string) => readProjectFile(p));

ipcMain.handle('project:save', async (_e, args: { path: string | null; content: string; suggestedName: string; backupOf?: string; backupLabel?: string }) => {
  let target = args.path;
  if (!target) {
    const r = await dialog.showSaveDialog(mainWindow!, {
      title: 'Gem projekt',
      defaultPath: path.join(app.getPath('documents'), sanitize(args.suggestedName) + '.strl'),
      filters: projectFilters,
    });
    if (r.canceled || !r.filePath) return null;
    target = r.filePath.toLowerCase().endsWith('.strl') ? r.filePath : r.filePath + '.strl';
  }
  // Første gem af en fil fra en ældre udgave: kopi af den gamle fil, før den overskrives (v0.27)
  let backup: string | null = null;
  if (args.backupOf && path.resolve(args.backupOf) === path.resolve(target) && fsSync.existsSync(target)) backup = await backupProjectFile(target, args.backupLabel ?? 'gammel');
  // Skriv først til en midlertidig fil, så en fejl ikke ødelægger det gemte projekt.
  const tmp = target + '.tmp';
  await fs.writeFile(tmp, args.content, 'utf8');
  await fs.rename(tmp, target);
  return { path: target, name: path.basename(target), backup };
});

ipcMain.handle('underlay:open', async () => {
  const r = await dialog.showOpenDialog(mainWindow!, {
    title: 'Indlæs plantegning',
    filters: [
      { name: 'Plantegning (PDF eller billede)', extensions: ['pdf', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] },
    ],
    properties: ['openFile'],
  });
  if (r.canceled || r.filePaths.length === 0) return null;
  const p = r.filePaths[0];
  const data = await fs.readFile(p);
  return { name: path.basename(p), ext: path.extname(p).slice(1).toLowerCase(), data: new Uint8Array(data) };
});

ipcMain.handle('pdf:export', async (e, args: { suggestedName: string; pageSize: 'A4' | 'A3'; landscape: boolean }) => {
  const r = await dialog.showSaveDialog(mainWindow!, {
    title: 'Gem PDF',
    defaultPath: path.join(app.getPath('documents'), sanitize(args.suggestedName) + '.pdf'),
    filters: [{ name: 'PDF', extensions: ['pdf'] }],
  });
  if (r.canceled || !r.filePath) return null;
  // Sidemargener males med vinduets baggrundsfarve – sæt den til hvid under udskrift.
  printing = true;
  mainWindow?.setBackgroundColor('#ffffff');
  let pdf: Buffer;
  try {
    pdf = await e.sender.printToPDF({
      pageSize: args.pageSize,
      landscape: args.landscape,
      printBackground: true,
      margins: { marginType: 'none' },
      preferCSSPageSize: true,
    });
  } finally {
    printing = false;
    mainWindow?.setBackgroundColor(windowColor());
  }
  await fs.writeFile(r.filePath, pdf);
  void shell.openPath(r.filePath);
  return r.filePath;
});

// --- Samlet PDF-mappe (v0.29): start (gem-dialog) → dele én ad gangen → saml, skriv og åbn ---------------
let folder: { filePath: string; parts: Uint8Array[]; cover?: Uint8Array } | null = null;

async function printPart(e: Electron.IpcMainInvokeEvent, pageSize: 'A4' | 'A3', landscape: boolean): Promise<Uint8Array> {
  printing = true;
  mainWindow?.setBackgroundColor('#ffffff');
  try {
    return await e.sender.printToPDF({ pageSize, landscape, printBackground: true, margins: { marginType: 'none' }, preferCSSPageSize: true });
  } finally {
    printing = false;
    mainWindow?.setBackgroundColor(windowColor());
  }
}

ipcMain.handle('pdf:folder-start', async (_e, args: { suggestedName: string }) => {
  const r = await dialog.showSaveDialog(mainWindow!, {
    title: 'Gem samlet PDF-mappe',
    defaultPath: path.join(app.getPath('documents'), sanitize(args.suggestedName) + '.pdf'),
    filters: [{ name: 'PDF', extensions: ['pdf'] }],
  });
  if (r.canceled || !r.filePath) return null;
  folder = { filePath: r.filePath, parts: [] };
  return r.filePath;
});

ipcMain.handle('pdf:folder-part', async (e, args: { pageSize: 'A4' | 'A3'; landscape: boolean; cover?: boolean }) => {
  if (!folder) throw new Error('PDF-mappen er ikke startet.');
  const pdf = await printPart(e, args.pageSize, args.landscape);
  if (args.cover) folder.cover = pdf;
  else folder.parts.push(pdf);
  return pageCount(pdf);
});

ipcMain.handle('pdf:folder-finish', async (_e, args: { footer: string; numbering: boolean; open?: boolean }) => {
  if (!folder) throw new Error('PDF-mappen er ikke startet.');
  const f = folder;
  folder = null;
  const pdf = await mergePdfs(f.parts, { cover: f.cover, footer: args.footer, numbering: args.numbering });
  await fs.writeFile(f.filePath, pdf);
  if (args.open !== false) void shell.openPath(f.filePath);
  return { filePath: f.filePath, pages: await pageCount(pdf) };
});

ipcMain.handle('pdf:folder-cancel', () => {
  folder = null;
});

ipcMain.handle('image:save', async (_e, args: { dataUrl: string; suggestedName: string }) => {
  const m = /^data:image\/png;base64,(.+)$/.exec(args.dataUrl);
  if (!m) return null;
  const r = await dialog.showSaveDialog(mainWindow!, {
    title: 'Gem billede',
    defaultPath: path.join(app.getPath('pictures'), sanitize(args.suggestedName) + '.png'),
    filters: [{ name: 'PNG-billede', extensions: ['png'] }],
  });
  if (r.canceled || !r.filePath) return null;
  await fs.writeFile(r.filePath, Buffer.from(m[1], 'base64'));
  return r.filePath;
});

ipcMain.handle('text:save', async (_e, args: { content: string; suggestedName: string; ext: string }) => {
  const ext = /^[a-z0-9]{1,5}$/i.test(args.ext) ? args.ext : 'txt';
  const r = await dialog.showSaveDialog(mainWindow!, {
    title: 'Gem fil',
    defaultPath: path.join(app.getPath('documents'), sanitize(args.suggestedName) + '.' + ext),
    filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
  });
  if (r.canceled || !r.filePath) return null;
  await fs.writeFile(r.filePath, args.content, 'utf8');
  return r.filePath;
});

const recoveryPath = () => path.join(app.getPath('userData'), 'gendannelse.strl');

ipcMain.handle('recovery:write', async (_e, content: string) => {
  await fs.writeFile(recoveryPath(), JSON.stringify({ savedAt: new Date().toISOString(), content }), 'utf8');
});
ipcMain.handle('recovery:read', async () => {
  try {
    return JSON.parse(await fs.readFile(recoveryPath(), 'utf8'));
  } catch {
    return null;
  }
});
ipcMain.handle('recovery:clear', async () => {
  await fs.rm(recoveryPath(), { force: true });
});

// --- Fejllog (v0.35.1) ----------------------------------------------------------------------------
// Fejl i programmet skrives i Fejllog.txt i Mine data, så ejeren kan sende den. Intet sendes nogen steder hen.
const errorLogPath = () => path.join(dataDir || app.getPath('userData'), 'Fejllog.txt');
const LOG_MAX = 512 * 1024;
let logQueue: Promise<void> = Promise.resolve();

function appendErrorLog(text: string): Promise<void> {
  logQueue = logQueue.then(async () => {
    const file = errorLogPath();
    try {
      const st = await fs.stat(file).catch(() => null);
      if (!st) await fs.writeFile(file, '\uFEFF', 'utf8'); // BOM, så Notesblok viser æøå
      else if (st.size > LOG_MAX) {
        const old = (await fs.readFile(file, 'utf8')).replace(/^\uFEFF/, '');
        await fs.writeFile(file, '\uFEFF' + old.slice(-LOG_MAX / 2), 'utf8');
      }
      await fs.appendFile(file, text.replace(/\r?\n/g, '\r\n') + '\r\n\r\n', 'utf8');
    } catch {
      /* loggen må aldrig selv give fejl */
    }
  });
  return logQueue;
}
const logHead = (what: string) => `=== ${new Date().toLocaleString('da-DK')} · Strømlinje ${app.getVersion()} · ${what} ===`;

ipcMain.handle('log:error', (_e, text: string) => appendErrorLog(String(text).slice(0, 20000)));
ipcMain.handle('log:open', async () => {
  const f = errorLogPath();
  if (fsSync.existsSync(f)) shell.showItemInFolder(f);
  else await shell.openPath(path.dirname(f));
});
process.on('uncaughtException', (e) => {
  void appendErrorLog(`${logHead('Fejl i hovedprogrammet')}\n${e.stack ?? e.message}`);
  dialog.showErrorBox('Fejl i Strømlinje', `${e.message}\n\nFejlen er skrevet i Fejllog.txt i mappen Mine data.`);
});

// --- Mine data (v0.22) ------------------------------------------------------------------------------
// Fælles data (prisbog, katalog, tabelværdier, smarthome-produkter, mine oplysninger) ligger som filer i én synlig
// mappe – standard Dokumenter\Strømlinje, kan ændres. Den første ændring hver dag gemmer en kopi af alle filerne
// i Backup\ÅÅÅÅ-MM-DD (de seneste 30 beholdes). Før indlæsning/gendannelse tages en ekstra kopi.
// standardsaet.json (v0.22) læses kun for at flytte sættene ind i kataloget (v0.23); derefter lægges filen til side.
const DATA_NAMES = ['prisbog', 'katalog', 'tabelvaerdier', 'standardsaet', 'smarthome', 'oplysninger'];
const isDataName = (n: unknown): n is string => typeof n === 'string' && DATA_NAMES.includes(n);
const KEEP_DAILY = 30;
const KEEP_EXTRA = 10;

interface AppSettings {
  /** Valgt datamappe (tom = standard). */
  dataDir?: string;
  /** Prisbog/katalog er flyttet fra programmets interne mappe (før v0.22). */
  migrated?: boolean;
  /** Lyst eller mørkt vindue (v0.39). */
  theme?: Theme;
}
const settingsPath = () => path.join(app.getPath('userData'), 'indstillinger.json');
function readSettings(): AppSettings {
  try {
    return JSON.parse(fsSync.readFileSync(settingsPath(), 'utf8'));
  } catch {
    return {};
  }
}
function writeSettings(s: AppSettings) {
  fsSync.mkdirSync(app.getPath('userData'), { recursive: true });
  fsSync.writeFileSync(settingsPath(), JSON.stringify(s, null, 2), 'utf8');
}
const defaultDataDir = () => path.join(app.getPath('documents'), 'Strømlinje');
let dataDir = '';
let dataWarning = '';
const dataFile = (name: string, dir = dataDir) => path.join(dir, name + '.json');

const README = [
  'Strømlinje – mine data',
  '',
  'Mappen rummer de data, der bruges i alle dine projekter:',
  '  prisbog.json        priser pr. EL-nr. og grossist',
  '  katalog.json        dine varer (katalog), også dine standardsæt',
  '  tabelvaerdier.json  rettede tabelværdier og verificering',
  '  smarthome.json      rettede smarthome-produkter',
  '  oplysninger.json    dine oplysninger (afsender på tilbud) og standardtekster',
  '',
  'Backup\\ har en kopi for hver dag, du har ændret noget (de seneste 30 dage),',
  'og en kopi før hver indlæsning og gendannelse.',
  'Backup\\Projekter\\ har en kopi af projekter fra ældre udgaver, taget første gang de gemmes i det nye format.',
  '',
  'Projekterne (.strl) gemmes der, hvor du vælger.',
  'Ret ikke filerne i hånden – brug Fil → Mine data i Strømlinje til at eksportere, indlæse og gendanne.',
  '',
].join('\r\n');

function prepareDir(dir: string) {
  fsSync.mkdirSync(dir, { recursive: true });
  const readme = path.join(dir, 'LÆS MIG.txt');
  let cur = '';
  try {
    cur = fsSync.readFileSync(readme, 'utf8');
  } catch {
    /* findes ikke */
  }
  if (cur !== '﻿' + README) fsSync.writeFileSync(readme, '﻿' + README, 'utf8');
}

/** Find datamappen ved start og flyt prisbog/katalog fra programmets interne mappe første gang. */
function initDataDir() {
  const s = readSettings();
  let dir = s.dataDir || defaultDataDir();
  try {
    prepareDir(dir);
  } catch (e) {
    dataWarning = `Mappen "${dir}" kunne ikke bruges (${(e as Error).message}). Data gemmes i stedet i "${defaultDataDir()}".`;
    dir = defaultDataDir();
    try {
      prepareDir(dir);
    } catch {
      dir = app.getPath('userData');
    }
  }
  dataDir = dir;
  if (!s.migrated) {
    for (const n of ['prisbog', 'katalog']) {
      const old = path.join(app.getPath('userData'), n + '.json');
      try {
        if (fsSync.existsSync(old) && !fsSync.existsSync(dataFile(n))) fsSync.copyFileSync(old, dataFile(n));
      } catch {
        /* prøv igen næste gang */
        return;
      }
    }
    try {
      writeSettings({ ...s, migrated: true });
    } catch {
      /* ignorer */
    }
  }
}

const pad = (n: number) => String(n).padStart(2, '0');
const localDay = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const backupRoot = (dir = dataDir) => path.join(dir, 'Backup');
const DAILY = /^\d{4}-\d{2}-\d{2}$/;
const EXTRA = /^\d{4}-\d{2}-\d{2} \d{2}\.\d{2}(\.\d{2})?( .*)?$/;

/** Kopiér datafilerne til en backupmappe. Giver antal filer (0 = intet at gemme, mappen oprettes ikke). */
async function copyDataTo(target: string): Promise<number> {
  const present = DATA_NAMES.filter((n) => fsSync.existsSync(dataFile(n)));
  if (!present.length) return 0;
  await fs.mkdir(target, { recursive: true });
  for (const n of present) await fs.copyFile(dataFile(n), path.join(target, n + '.json'));
  return present.length;
}

async function pruneBackups() {
  let names: string[] = [];
  try {
    names = (await fs.readdir(backupRoot(), { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name);
  } catch {
    return;
  }
  const drop = [...names.filter((n) => DAILY.test(n)).sort().reverse().slice(KEEP_DAILY), ...names.filter((n) => EXTRA.test(n)).sort().reverse().slice(KEEP_EXTRA)];
  for (const n of drop) await fs.rm(path.join(backupRoot(), n), { recursive: true, force: true }).catch(() => {});
}

let daily: { day: string; dir: string; p: Promise<void> } | null = null;
/** Dagens backup tages før den første ændring (alle skrivninger venter på den). */
function dailyBackup(): Promise<void> {
  const day = localDay();
  if (!daily || daily.day !== day || daily.dir !== dataDir) {
    const target = path.join(backupRoot(), day);
    daily = {
      day,
      dir: dataDir,
      p: (async () => {
        if (fsSync.existsSync(target)) return;
        if (await copyDataTo(target)) await pruneBackups();
      })().catch(() => {}),
    };
  }
  return daily.p;
}

/** En ekstra backup nu (fx før indlæsning). Giver mappens navn eller null, hvis der ikke er noget at gemme. */
async function extraBackup(label: string): Promise<string | null> {
  await dailyBackup();
  const d = new Date();
  const clean = String(label ?? '')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '')
    .trim()
    .slice(0, 40);
  let name = `${localDay(d)} ${pad(d.getHours())}.${pad(d.getMinutes())}.${pad(d.getSeconds())}${clean ? ' ' + clean : ''}`;
  if (fsSync.existsSync(path.join(backupRoot(), name))) name += ' (2)';
  const n = await copyDataTo(path.join(backupRoot(), name));
  if (!n) return null;
  await pruneBackups();
  return name;
}

/** Kopier af projektfiler fra ældre udgaver (beholdes – de er små). */
const projectBackupDir = () => path.join(backupRoot(), 'Projekter');

/** Kopiér en projektfil til Backup\Projekter, fx "Hus (før 0.27).strl". Giver filnavnet. */
async function backupProjectFile(file: string, label: string): Promise<string> {
  const dir = projectBackupDir();
  const base = path.basename(file, path.extname(file));
  const clean = sanitize(label).slice(0, 40);
  let name = `${base} (${clean}).strl`;
  if (fsSync.existsSync(path.join(dir, name))) {
    const d = new Date();
    name = `${base} (${clean}) ${localDay(d)} ${pad(d.getHours())}.${pad(d.getMinutes())}.${pad(d.getSeconds())}.strl`;
  }
  try {
    await fs.mkdir(dir, { recursive: true });
    await fs.copyFile(file, path.join(dir, name));
  } catch (e) {
    throw new Error(`Kunne ikke lægge en kopi af den gamle projektfil i Mine data (${(e as Error).message}). Projektet er ikke gemt – prøv "Gem som" med et nyt navn.`);
  }
  return name;
}

// Én skrivning ad gangen pr. fil
const writeChains = new Map<string, Promise<void>>();
function queueWrite(name: string, content: string): Promise<void> {
  const prev = writeChains.get(name) ?? Promise.resolve();
  const next = prev
    .catch(() => {})
    .then(async () => {
      await dailyBackup();
      const p = dataFile(name);
      const tmp = p + '.tmp';
      await fs.writeFile(tmp, content, 'utf8');
      await fs.rename(tmp, p);
    });
  writeChains.set(name, next);
  return next;
}

async function dataInfo() {
  const files = [];
  for (const n of DATA_NAMES) {
    try {
      const st = await fs.stat(dataFile(n));
      files.push({ name: n, size: st.size, modified: st.mtime.toISOString() });
    } catch {
      /* findes ikke endnu */
    }
  }
  const backups = [];
  try {
    for (const d of await fs.readdir(backupRoot(), { withFileTypes: true })) {
      if (!d.isDirectory() || !(DAILY.test(d.name) || EXTRA.test(d.name))) continue;
      const inside = (await fs.readdir(path.join(backupRoot(), d.name)).catch(() => [] as string[])).filter((f) => isDataName(f.replace(/\.json$/, '')));
      backups.push({ name: d.name, files: inside.map((f) => f.replace(/\.json$/, '')) });
    }
  } catch {
    /* ingen backup endnu */
  }
  backups.sort((a, b) => (a.name < b.name ? 1 : -1));
  return { dir: dataDir, defaultDir: defaultDataDir(), isDefault: path.resolve(dataDir) === path.resolve(defaultDataDir()), warning: dataWarning, files, backups };
}

ipcMain.on('userdata:read-sync', (e, name: string) => {
  try {
    e.returnValue = isDataName(name) ? fsSync.readFileSync(dataFile(name), 'utf8') : null;
  } catch {
    e.returnValue = null;
  }
});
ipcMain.handle('userdata:read', async (_e, name: string) => {
  if (!isDataName(name)) return null;
  try {
    return await fs.readFile(dataFile(name), 'utf8');
  } catch {
    return null;
  }
});
ipcMain.handle('userdata:write', async (_e, name: string, content: string) => {
  if (!isDataName(name) || typeof content !== 'string') throw new Error('Ukendt datafil');
  await queueWrite(name, content);
});
ipcMain.handle('userdata:info', () => dataInfo());
ipcMain.handle('userdata:open-folder', async (_e, sub?: string) => {
  const target = sub === 'backup' ? backupRoot() : sub === 'projekter' ? projectBackupDir() : dataDir;
  await fs.mkdir(target, { recursive: true }).catch(() => {});
  await shell.openPath(target);
});
ipcMain.handle('userdata:choose-folder', async () => {
  const r = await dialog.showOpenDialog(mainWindow!, {
    title: 'Vælg mappe til Mine data',
    defaultPath: dataDir,
    properties: ['openDirectory', 'createDirectory'],
  });
  return r.canceled || !r.filePaths[0] ? null : r.filePaths[0];
});
ipcMain.handle('userdata:set-folder', async (_e, dir: string | null) => {
  await Promise.all([...writeChains.values()].map((p) => p.catch(() => {})));
  const target = dir ? path.resolve(dir) : defaultDataDir();
  prepareDir(target);
  dataDir = target;
  dataWarning = '';
  daily = null;
  writeSettings({ ...readSettings(), dataDir: dir ? target : undefined });
  return dataInfo();
});
ipcMain.handle('userdata:backup', (_e, label: string) => extraBackup(label));
ipcMain.handle('userdata:retire', async (_e, name: string) => {
  if (name !== 'standardsaet') throw new Error('Ukendt datafil');
  await (writeChains.get(name) ?? Promise.resolve()).catch(() => {});
  const src = dataFile(name);
  if (!fsSync.existsSync(src)) return;
  let target = path.join(dataDir, name + '.flyttet.json');
  if (fsSync.existsSync(target)) target = path.join(dataDir, `${name}.flyttet ${Date.now()}.json`);
  await fs.rename(src, target);
});
ipcMain.handle('userdata:read-backup', async (_e, name: string) => {
  if (typeof name !== 'string' || !(DAILY.test(name) || EXTRA.test(name))) return null;
  const out: Record<string, string> = {};
  for (const n of DATA_NAMES) {
    try {
      out[n] = await fs.readFile(path.join(backupRoot(), name, n + '.json'), 'utf8');
    } catch {
      /* ikke med i denne backup */
    }
  }
  return out;
});
ipcMain.handle('userdata:open-bundle', async () => {
  const r = await dialog.showOpenDialog(mainWindow!, {
    title: 'Indlæs data',
    defaultPath: dataDir,
    filters: [
      { name: 'Strømlinje-data (JSON)', extensions: ['json'] },
      { name: 'Alle filer', extensions: ['*'] },
    ],
    properties: ['openFile'],
  });
  if (r.canceled || !r.filePaths[0]) return null;
  const f = r.filePaths[0];
  return { name: path.basename(f), content: await fs.readFile(f, 'utf8') };
});
ipcMain.handle('data:open', async () => {
  const r = await dialog.showOpenDialog(mainWindow!, {
    title: 'Vælg prisfil',
    filters: [
      { name: 'Prisfil (CSV, Excel)', extensions: ['csv', 'txt', 'tsv', 'xlsx'] },
      { name: 'Alle filer', extensions: ['*'] },
    ],
    properties: ['openFile'],
  });
  if (r.canceled || !r.filePaths[0]) return null;
  const f = r.filePaths[0];
  return { name: path.basename(f), ext: path.extname(f).slice(1).toLowerCase(), data: new Uint8Array(await fs.readFile(f)) };
});

ipcMain.handle('app:initial-file', () => {
  const f = pendingOpenFile;
  pendingOpenFile = null;
  return f;
});
ipcMain.handle('app:version', () => app.getVersion());
// Automatiske priser fra byggemarkeder (v0.34): offentlige sider i et skjult vindue, én butik pr. "slot".
ipcMain.handle('prices:page', (_e, url: string, slot: string) => snapshotPage(String(url), String(slot || 'standard').slice(0, 40)));
ipcMain.handle('prices:text', (_e, url: string) => fetchText(String(url)));
ipcMain.handle('prices:done', (_e, slot?: string) => closeSlot(slot ? String(slot) : undefined));
ipcMain.handle('app:open-external', async (_e, url: string) => {
  if (/^https?:\/\//.test(url)) await shell.openExternal(url);
});
ipcMain.on('app:confirm-close', () => {
  allowClose = true;
  mainWindow?.close();
});

function sanitize(name: string) {
  return (name || 'Projekt').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim() || 'Projekt';
}
