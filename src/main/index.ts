import { app, BrowserWindow, Menu, net, protocol, session } from 'electron';
import { join, normalize, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

// Laptops with two GPUs: ask for the fast one.
app.commandLine.appendSwitch('force_high_performance_gpu');

const RENDERER_DIR = join(__dirname, '../renderer');
const DEV_URL = app.isPackaged ? undefined : process.env['ELECTRON_RENDERER_URL'];
const DEBUG = process.env['BOT_OFFICE_DEBUG'] === '1';
const CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' data: blob:; connect-src 'self' data: blob:; object-src 'none'; base-uri 'none'";

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

/** Serves the built renderer. Files outside it are never readable. */
function serveRenderer(): void {
  protocol.handle('app', async (request) => {
    const { pathname } = new URL(request.url);
    const file = normalize(join(RENDERER_DIR, decodeURIComponent(pathname)));
    if (!file.startsWith(RENDERER_DIR + sep)) return new Response('Forbidden', { status: 403 });
    const response = await net.fetch(pathToFileURL(file).toString());
    const headers = new Headers(response.headers);
    headers.set('Content-Security-Policy', CSP);
    return new Response(response.body, { status: response.status, headers });
  });
}

function createWindow(): void {
  const window = new BrowserWindow({
    width: 1536,
    height: 1024,
    useContentSize: true,
    title: 'Bot Office',
    backgroundColor: '#1b1410',
    show: false,
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });

  window.once('ready-to-show', () => window.show());
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => event.preventDefault());

  const url = new URL(DEV_URL ?? 'app://office/index.html');
  if (DEBUG) url.searchParams.set('debug', '1');
  void window.loadURL(url.toString());
}

void app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  // The office needs no browser permissions at all.
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  serveRenderer();
  createWindow();
});

app.on('window-all-closed', () => app.quit());
