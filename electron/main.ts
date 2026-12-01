import { app, BrowserWindow, dialog, ipcMain, Menu, protocol, shell } from 'electron';
import { promises as fs } from 'node:fs';
import path from 'node:path';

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

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    title: 'Strømlinje',
    backgroundColor: '#f4f5f7',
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
        const ok = await mainWindow!.webContents.executeJavaScript(
          "!!document.querySelector('[data-testid=canvas]') && document.querySelectorAll('.palette-item').length > 10",
        );
        console.log(JSON.stringify({ selftest: ok ? 'ok' : 'fejl', errors }));
        app.exit(ok ? 0 : 1);
      }, 4000);
    });
  }

  mainWindow.on('close', (e) => {
    if (allowClose) return;
    e.preventDefault();
    mainWindow?.webContents.send('app:close-request');
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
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

ipcMain.handle('project:save', async (_e, args: { path: string | null; content: string; suggestedName: string }) => {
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
  // Skriv først til en midlertidig fil, så en fejl ikke ødelægger det gemte projekt.
  const tmp = target + '.tmp';
  await fs.writeFile(tmp, args.content, 'utf8');
  await fs.rename(tmp, target);
  return { path: target, name: path.basename(target) };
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
    mainWindow?.setBackgroundColor('#f4f5f7');
  }
  await fs.writeFile(r.filePath, pdf);
  void shell.openPath(r.filePath);
  return r.filePath;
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

// Fælles prisbog i programmets datamappe. Den forrige version gemmes som backup.
const pricebookPath = () => path.join(app.getPath('userData'), 'prisbog.json');
ipcMain.handle('pricebook:read', async () => {
  try {
    return await fs.readFile(pricebookPath(), 'utf8');
  } catch {
    return null;
  }
});
ipcMain.handle('pricebook:write', async (_e, content: string) => {
  const p = pricebookPath();
  const tmp = p + '.tmp';
  await fs.writeFile(tmp, content, 'utf8');
  await fs.copyFile(p, p.replace(/\.json$/, '.backup.json')).catch(() => {});
  await fs.rename(tmp, p);
});
// Varekatalog (v0.18) – samme mappe og samme backup som prisbogen.
const catalogPath = () => path.join(app.getPath('userData'), 'katalog.json');
ipcMain.handle('catalog:read', async () => {
  try {
    return await fs.readFile(catalogPath(), 'utf8');
  } catch {
    return null;
  }
});
ipcMain.handle('catalog:write', async (_e, content: string) => {
  const p = catalogPath();
  const tmp = p + '.tmp';
  await fs.writeFile(tmp, content, 'utf8');
  await fs.copyFile(p, p.replace(/\.json$/, '.backup.json')).catch(() => {});
  await fs.rename(tmp, p);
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
