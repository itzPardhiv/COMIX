import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pathToFileURL } from 'node:url';
import { app, BrowserWindow, dialog, ipcMain, Menu, protocol, session } from 'electron';
import { ArchiveManager } from './formats/archiveManager';
import { cleanupStaleTempDirs } from './formats/helpers';
import { shutdown7zEngine } from './formats/sevenZipEngine';
import { shutdownRarEngine } from './formats/unrarEngine';
import {
  isAllowedAppOrigin,
  isBlockedOutboundUrl,
  validateFilePathArg,
  validateOpenPathsArg,
  validateProgressPayload,
  validateSaveCoverArgs,
  validateSessionId,
} from './security/ipcValidation';
import { ProgressStore } from './storage/progressStore';

const SUPPORTED_EXTENSIONS = new Set([
  '.cbr',
  '.cbz',
  '.cb7',
  '.cbt',
  '.pdf',
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.rar',
  '.zip',
  '.7z',
  '.tar',
  '.tgz',
]);

// Disable Chromium background network activity (telemetry, component updater, spellcheck downloads)
app.commandLine.appendSwitch('disable-background-networking');

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'comix-page',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

let mainWindow: BrowserWindow | null = null;
let progressStore: ProgressStore;
let archiveManager: ArchiveManager;
let pendingInitialFile: string | null = null;

const INDEX_HTML_PATH = path.join(__dirname, '..', '..', 'dist', 'index.html');
const INDEX_FILE_URL = pathToFileURL(INDEX_HTML_PATH).toString();
const DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL;
const ALLOWED_DEV_ORIGIN = DEV_SERVER_URL ? new URL(DEV_SERVER_URL).origin : undefined;

function assertTrustedSender(event: Electron.IpcMainInvokeEvent): void {
  if (!mainWindow || event.sender !== mainWindow.webContents) {
    throw new Error('Unauthorized IPC sender.');
  }
  const senderUrl = event.senderFrame?.url ?? event.sender.getURL();
  if (!isAllowedAppOrigin(senderUrl, INDEX_FILE_URL, DEV_SERVER_URL)) {
    throw new Error('Untrusted IPC origin.');
  }
}

function extractSupportedFileFromArgv(argv: string[]): string | null {
  const appPath = path.resolve(app.getAppPath()).toLowerCase();
  const exePath = path.resolve(process.execPath).toLowerCase();
  for (const arg of argv.slice(1)) {
    if (!arg || arg.startsWith('-') || arg === '.') {
      continue;
    }
    try {
      const resolved = path.resolve(arg);
      const lower = resolved.toLowerCase();
      if (lower === appPath || lower === exePath) {
        continue;
      }
      if (fs.existsSync(resolved)) {
        const stat = fs.statSync(resolved);
        const ext = path.extname(resolved).toLowerCase();
        if (stat.isDirectory() || SUPPORTED_EXTENSIONS.has(ext)) {
          return resolved;
        }
      }
    } catch {
      // ignore invalid path args
    }
  }
  return null;
}

function resolveAppIcon(): string | undefined {
  const candidates = [
    path.join(app.getAppPath(), 'build', 'icon.ico'),
    path.join(process.resourcesPath ?? '', 'icon.ico'),
    path.join(__dirname, '..', '..', 'build', 'icon.ico'),
  ];
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

type ParsedComixUrl =
  | { kind: 'page'; sessionId: string; pageIndex: number }
  | { kind: 'pdf'; sessionId: string }
  | { kind: 'cover'; coverId: string };

function parseComixPageUrl(rawUrl: string): ParsedComixUrl | null {
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== 'comix-page:') {
      return null;
    }
    const parts = url.pathname.split('/').filter(Boolean);
    if (url.hostname === 'cover' && parts.length === 1) {
      if (!/^[a-f0-9]{40}$/i.test(parts[0])) {
        return null;
      }
      return { kind: 'cover', coverId: parts[0] };
    }
    if (url.hostname !== 'session') {
      return null;
    }
    const sessionId = validateSessionId(parts[0]);
    if (parts.length === 2 && parts[1] === 'pdf') {
      return { sessionId, kind: 'pdf' };
    }
    if (parts.length === 3 && parts[1] === 'page') {
      if (!/^\d+$/.test(parts[2])) {
        return null;
      }
      const idx = Number.parseInt(parts[2], 10);
      if (!Number.isSafeInteger(idx) || idx < 0) {
        return null;
      }
      return { sessionId, kind: 'page', pageIndex: idx };
    }
    return null;
  } catch {
    return null;
  }
}

async function handleComixProtocol(request: Request): Promise<Response> {
  const parsed = parseComixPageUrl(request.url);
  if (!parsed) {
    return new Response('Invalid COMIX page URL', {
      status: 400,
      headers: { 'X-Content-Type-Options': 'nosniff' },
    });
  }

  if (parsed.kind === 'cover') {
    const coverPath = progressStore.getCoverFilePath(parsed.coverId);
    if (!coverPath) {
      return new Response('Cover not found', {
        status: 404,
        headers: { 'X-Content-Type-Options': 'nosniff' },
      });
    }
    const buf = await fs.promises.readFile(coverPath);
    return new Response(new Uint8Array(buf), {
      status: 200,
      headers: {
        'Content-Type': 'image/jpeg',
        'Content-Length': String(buf.byteLength),
        'Cache-Control': 'private, max-age=3600',
        'Access-Control-Allow-Origin': '*',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }

  const provider = archiveManager.getSession(parsed.sessionId);
  if (!provider) {
    return new Response('Comic session not found', {
      status: 404,
      headers: { 'X-Content-Type-Options': 'nosniff' },
    });
  }

  if (parsed.kind === 'pdf') {
    const pdfPath = provider.getPdfFilePath?.();
    if (!pdfPath || !fs.existsSync(pdfPath)) {
      return new Response('PDF file not found', {
        status: 404,
        headers: { 'X-Content-Type-Options': 'nosniff' },
      });
    }
    const stat = await fs.promises.stat(pdfPath);
    const totalSize = stat.size;
    const rangeHeader = request.headers.get('range');

    if (rangeHeader) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
      if (match) {
        const start = match[1] ? Number.parseInt(match[1], 10) : 0;
        const end = match[2] ? Math.min(Number.parseInt(match[2], 10), totalSize - 1) : totalSize - 1;
        if (start >= 0 && end >= start && start < totalSize) {
          const stream = fs.createReadStream(pdfPath, { start, end });
          return new Response(
            Readable.toWeb(stream) as unknown as ConstructorParameters<typeof Response>[0],
            {
              status: 206,
              headers: {
                'Content-Type': 'application/pdf',
                'Content-Length': String(end - start + 1),
                'Content-Range': `bytes ${start}-${end}/${totalSize}`,
                'Accept-Ranges': 'bytes',
                'X-Content-Type-Options': 'nosniff',
              },
            }
          );
        }
      }
      return new Response(null, {
        status: 416,
        headers: { 'Content-Range': `bytes */${totalSize}` },
      });
    }

    const stream = fs.createReadStream(pdfPath);
    return new Response(
      Readable.toWeb(stream) as unknown as ConstructorParameters<typeof Response>[0],
      {
        status: 200,
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Length': String(totalSize),
          'Accept-Ranges': 'bytes',
          'X-Content-Type-Options': 'nosniff',
        },
      }
    );
  }

  try {
    const pageIndex = parsed.pageIndex;
    if (pageIndex >= provider.totalPages) {
      return new Response('Page index out of range', {
        status: 404,
        headers: { 'X-Content-Type-Options': 'nosniff' },
      });
    }
    const meta = provider.pages[pageIndex];
    const buf = await provider.getPageBuffer(pageIndex);
    return new Response(new Uint8Array(buf), {
      status: 200,
      headers: {
        'Content-Type': meta?.mimeType ?? 'application/octet-stream',
        'Content-Length': String(buf.byteLength),
        'Cache-Control': 'private, max-age=3600',
        'Access-Control-Allow-Origin': '*',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to extract comic page';
    return new Response(msg, {
      status: 500,
      headers: { 'X-Content-Type-Options': 'nosniff' },
    });
  }
}

function configureSessionSecurity(): void {
  const ses = session.defaultSession;
  ses.setSpellCheckerEnabled(false);

  // Deny all browser permission requests (camera, mic, geolocation, notifications, etc.)
  ses.setPermissionRequestHandler((_webContents, _permission, callback) => {
    callback(false);
  });
  ses.setPermissionCheckHandler(() => false);

  // Strictly block all external network requests (zero telemetry, zero remote loading)
  ses.webRequest.onBeforeRequest((details, callback) => {
    if (isBlockedOutboundUrl(details.url, ALLOWED_DEV_ORIGIN)) {
      callback({ cancel: true });
      return;
    }
    callback({ cancel: false });
  });
}

function createMainWindow(): BrowserWindow {
  const icon = resolveAppIcon();
  const win = new BrowserWindow({
    width: 1320,
    height: 880,
    minWidth: 780,
    minHeight: 540,
    title: 'COMIX',
    icon,
    backgroundColor: '#161616',
    show: false,
    autoHideMenuBar: true,
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#161616',
      symbolColor: '#c9c7c2',
      height: 40,
    },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      nodeIntegrationInWorker: false,
      nodeIntegrationInSubFrames: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
      spellcheck: false,
    },
  });

  // Block all unauthorized popup windows
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  // Block all unexpected navigations outside the application's own entry page
  win.webContents.on('will-navigate', (event, navigationUrl) => {
    if (!isAllowedAppOrigin(navigationUrl, INDEX_FILE_URL, DEV_SERVER_URL)) {
      event.preventDefault();
    }
  });

  win.webContents.on('will-attach-webview', (event) => {
    event.preventDefault();
  });

  win.once('ready-to-show', () => {
    win.show();
  });

  win.on('enter-full-screen', () => {
    win.webContents.send('comix:fullscreen-changed', true);
  });

  win.on('leave-full-screen', () => {
    win.webContents.send('comix:fullscreen-changed', false);
  });

  if (DEV_SERVER_URL) {
    void win.loadURL(DEV_SERVER_URL);
  } else {
    void win.loadFile(INDEX_HTML_PATH);
  }

  return win;
}

function registerIpcHandlers(): void {
  ipcMain.handle('comix:open-file-dialog', async (event) => {
    assertTrustedSender(event);
    const win = mainWindow ?? BrowserWindow.getFocusedWindow();
    const options: Electron.OpenDialogOptions = {
      title: 'Open Comic File',
      buttonLabel: 'Open Comic',
      properties: ['openFile', 'multiSelections'],
      filters: [
        {
          name: 'All Supported Comics',
          extensions: ['cbr', 'cbz', 'cb7', 'cbt', 'pdf', 'jpg', 'jpeg', 'png', 'webp'],
        },
        {
          name: 'Comic Archives (CBR, CBZ, CB7, CBT)',
          extensions: ['cbr', 'cbz', 'cb7', 'cbt'],
        },
        {
          name: 'PDF Documents',
          extensions: ['pdf'],
        },
        {
          name: 'Images (JPG, PNG, WEBP)',
          extensions: ['jpg', 'jpeg', 'png', 'webp'],
        },
        {
          name: 'All Files',
          extensions: ['*'],
        },
      ],
    };
    const result = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options);

    if (result.canceled || result.filePaths.length === 0) {
      return null;
    }

    return archiveManager.openPaths(result.filePaths);
  });

  ipcMain.handle('comix:open-paths', async (event, rawPaths: unknown) => {
    assertTrustedSender(event);
    const paths = validateOpenPathsArg(rawPaths);
    return archiveManager.openPaths(paths);
  });

  ipcMain.handle('comix:load-sibling-images', async (event, rawFilePath: unknown) => {
    assertTrustedSender(event);
    const filePath = validateFilePathArg(rawFilePath);
    return archiveManager.openFolderFromImage(filePath);
  });

  ipcMain.handle('comix:close-session', async (event, rawSessionId: unknown) => {
    assertTrustedSender(event);
    const sessionId = validateSessionId(rawSessionId);
    await archiveManager.closeSession(sessionId);
  });

  ipcMain.handle('comix:get-recent-files', (event) => {
    assertTrustedSender(event);
    return progressStore.getRecentFiles();
  });

  ipcMain.handle('comix:remove-recent-file', (event, rawFilePath: unknown) => {
    assertTrustedSender(event);
    const filePath = validateFilePathArg(rawFilePath);
    return progressStore.removeRecentFile(filePath);
  });

  ipcMain.handle('comix:clear-recent-files', (event) => {
    assertTrustedSender(event);
    progressStore.clearRecentFiles();
  });

  ipcMain.handle('comix:save-progress', (event, rawPayload: unknown) => {
    assertTrustedSender(event);
    const payload = validateProgressPayload(rawPayload);
    progressStore.saveProgress(payload);
  });

  ipcMain.handle(
    'comix:save-cover',
    (event, rawFilePath: unknown, rawDataUrl: unknown) => {
      assertTrustedSender(event);
      const { filePath, dataUrl } = validateSaveCoverArgs(rawFilePath, rawDataUrl);
      progressStore.saveCoverDataUrl(filePath, dataUrl);
    }
  );

  ipcMain.handle('comix:toggle-fullscreen', (event) => {
    assertTrustedSender(event);
    if (!mainWindow) return false;
    const next = !mainWindow.isFullScreen();
    mainWindow.setFullScreen(next);
    return next;
  });

  ipcMain.handle('comix:set-fullscreen', (event, rawFullscreen: unknown) => {
    assertTrustedSender(event);
    if (typeof rawFullscreen !== 'boolean') {
      throw new Error('Invalid fullscreen argument.');
    }
    if (!mainWindow) return false;
    mainWindow.setFullScreen(rawFullscreen);
    return mainWindow.isFullScreen();
  });

  ipcMain.handle('comix:is-fullscreen', (event) => {
    assertTrustedSender(event);
    return mainWindow ? mainWindow.isFullScreen() : false;
  });

  ipcMain.handle('comix:get-initial-file', (event) => {
    assertTrustedSender(event);
    const file = pendingInitialFile;
    pendingInitialFile = null;
    return file;
  });
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  pendingInitialFile = extractSupportedFileFromArgv(process.argv);

  app.on('web-contents-created', (_event, contents) => {
    contents.on('will-attach-webview', (e) => e.preventDefault());
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    const blockForeignNavigation = (e: Electron.Event, url: string) => {
      if (!isAllowedAppOrigin(url, INDEX_FILE_URL, DEV_SERVER_URL)) {
        e.preventDefault();
      }
    };
    contents.on('will-navigate', blockForeignNavigation);
    contents.on('will-redirect', blockForeignNavigation);
  });

  app.on('second-instance', (_event, argv) => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) {
        mainWindow.restore();
      }
      mainWindow.focus();
      const externalFile = extractSupportedFileFromArgv(argv);
      if (externalFile) {
        mainWindow.webContents.send('comix:open-external-file', externalFile);
      }
    }
  });

  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    configureSessionSecurity();
    await cleanupStaleTempDirs();

    progressStore = new ProgressStore(path.join(app.getPath('userData'), 'comix-progress.json'));
    archiveManager = new ArchiveManager(progressStore);

    protocol.handle('comix-page', handleComixProtocol);
    registerIpcHandlers();

    mainWindow = createMainWindow();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  let isCleaningUp = false;
  app.on('before-quit', (event) => {
    if (isCleaningUp) {
      return;
    }
    isCleaningUp = true;
    event.preventDefault();
    Promise.resolve(archiveManager?.closeAllSessions())
      .catch(() => undefined)
      .then(() => Promise.all([shutdown7zEngine(), shutdownRarEngine()]))
      .catch(() => undefined)
      .finally(() => {
        app.quit();
      });
  });
}
