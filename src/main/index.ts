import { app, BrowserWindow, dialog, Menu, nativeTheme, net, protocol, screen, session } from 'electron';
import { join, normalize, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Engine } from '../engine/engine';
import { looksOf, startBrowser } from './browser';
import type { Browser } from './browser/browser';
import { Browsers, startChrome } from './chrome';
import type { Chrome } from './chrome/chrome';
import { startUpdates } from './updates';
import type { Updates } from './updates/updater';
import { PageEyes } from './browser/eyes';
import { Hands, testSites } from './browser/hands';
import { Windows } from './desktop';
import { startEngine } from './engine';
import { Problem } from '../shared/problem';
import { introduce } from './installed';
import { SAMPLE, sampleReady, tidySamples } from './sample';
import { ground, wearStored } from './theme';
import { toFront } from './window';

// Laptops with two GPUs: ask for the fast one.
app.commandLine.appendSwitch('force_high_performance_gpu');
// After a graphics crash the page may use 3D again; how often is decided below.
app.disableDomainBlockingFor3DAPIs();
// only checks have such names, and never the finished app
const tests = testSites(app.isPackaged, process.env);
if (tests.length) {
  app.commandLine.appendSwitch('host-resolver-rules', tests.map((name) => `MAP ${name} 127.0.0.1`).join(','));
  // a proxy of this computer would look for them elsewhere
  app.commandLine.appendSwitch('no-proxy-server');
}

const RENDERER_DIR = join(__dirname, '../renderer');
const DEV_URL = app.isPackaged ? undefined : process.env['ELECTRON_RENDERER_URL'];
/** Every switch for developers is dead in the finished app, whatever its environment says. */
const DEBUG = !app.isPackaged && process.env['BOT_OFFICE_DEBUG'] === '1';
/** The demo office: scripted robots without agents, for looking at the scene. Always labelled. */
const DEMO = !SAMPLE && !app.isPackaged && process.env['BOT_OFFICE_DEMO'] === '1';
const CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' data: blob:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'; frame-ancestors 'none'";

introduce();

// Check scripts and the sample never touch the real office.
if (SAMPLE) {
  app.setPath('userData', SAMPLE.folder);
  app.setPath('sessionData', SAMPLE.folder);
} else if (DEBUG) {
  app.setPath('userData', process.env['BOT_OFFICE_DATA'] ?? join(app.getAppPath(), 'out/debug-data'));
  app.setPath('downloads', join(app.getPath('userData'), 'saved'));
}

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

function createWindow(): BrowserWindow {
  // enlarged by Windows, a small screen has less room than the size we like best; a frame and a title need some of it
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  const window = new BrowserWindow({
    width: Math.min(1536, width - 16),
    height: Math.min(1024, height - 48),
    minWidth: Math.min(880, width),
    minHeight: Math.min(520, height),
    useContentSize: true,
    title: 'Bot Office',
    backgroundColor: ground(),
    show: false,
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      preload: join(__dirname, '../preload/index.js'),
    },
  });

  const follow = (): void => window.setBackgroundColor(ground());
  nativeTheme.on('updated', follow);
  window.once('closed', () => nativeTheme.off('updated', follow));
  window.once('ready-to-show', () => { window.show(); if (SAMPLE) sampleReady(); });

  const url = new URL(DEV_URL ?? 'app://office/index.html');
  if (DEBUG) url.searchParams.set('debug', '1');
  if (SAMPLE) url.searchParams.set('sample', '1');
  if (DEMO) url.searchParams.set('demo', '1');
  if (DEBUG && process.env['BOT_OFFICE_TIME']) url.searchParams.set('time', process.env['BOT_OFFICE_TIME']);
  void window.loadURL(url.toString());
  return window;
}

/** Our own page, as built or from the dev server. */
const trusted = (url: string): boolean => {
  const page = new URL(url);
  return page.protocol === 'app:' ? page.host === 'office' : DEV_URL !== undefined && page.origin === new URL(DEV_URL).origin;
};

// Whatever the app ever shows: no second window and nothing embedded. The tabs of the user and the windows of the employees,
// which have sessions of their own, put their own rules on top; everything else is our page and stays at its address.
app.on('web-contents-created', (_event, contents) => {
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-attach-webview', (event) => event.preventDefault());
  if (contents.session !== session.defaultSession) return;
  // our page may start again, as "try again" does, and go nowhere else
  contents.on('will-frame-navigate', (event) => { if (!event.isMainFrame || event.url !== contents.getURL()) event.preventDefault(); });
  contents.on('will-redirect', (event) => event.preventDefault());
});

/** The window of the office. Employees look at pages in windows of their own that nobody sees. */
let office: BrowserWindow | null = null;
let engine: Promise<Engine> | undefined;
let browser: Browser | undefined;
let chrome: Chrome | undefined;
let updates: Updates | undefined;
// Two engines must not share one office. The second copy only brings the first to the front.
const alone = app.requestSingleInstanceLock();
if (!alone) app.quit();
app.on('second-instance', () => {
  toFront(office);
});

if (alone) void app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  // before the first window, so that it never shows the wrong one for a moment
  wearStored(SAMPLE ? SAMPLE.theme : DEBUG ? process.env['BOT_OFFICE_THEME'] : undefined);
  // The office needs no browser permissions at all.
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  session.defaultSession.setDevicePermissionHandler(() => false);
  serveRenderer();
  if (!SAMPLE) tidySamples();
  const eyes = new PageEyes();
  const hands = new Hands();
  const browsers = new Browsers(hands);
  const windows = new Windows(app.getPath('userData'));
  engine = startEngine(trusted, eyes, browsers, windows, () => office);
  // the language is in the data that could not be opened, so both are said
  engine.catch((error: Error) => dialog.showErrorBox('Bot Office', error instanceof Problem && error.code === 'no-copy'
    ? `پیش از به‌روزرسانی باید از داده‌های دفتر یک کپی گرفته شود و این کار نشد؛ شاید دیسک پر است. چیزی عوض نشده است. کمی جا باز کنید و برنامه را دوباره باز کنید.\n\nBefore the update your office is copied, and that did not work; the disk may be full. Nothing was changed. Make some room and open the app again.\n\n${error.message}`
    : `The office could not start its engine, so no agent can work.\n\n${error.message}`));
  office = createWindow();
  // hidden windows must not keep the app alive
  office.on('closed', () => { office = null; eyes.close(); windows.close(); });
  browser = startBrowser(office, engine, trusted);
  hands.connect(browser, looksOf(engine));
  windows.connect(looksOf(engine));
  chrome = startChrome(office, engine, hands, trusted);
  browsers.connect(chrome);
  updates = startUpdates(engine, browser, () => office, trusted);
  office.on('session-end', () => updates?.forget());
});

// The baked light, the reflections and a half loaded office do not come back after a graphics crash, so the page
// starts again. The engine lives here and does not notice. A computer that keeps crashing is left alone.
const crashes: number[] = [];
app.on('child-process-gone', (_event, { type, reason }) => {
  if (type !== 'GPU' || reason === 'clean-exit') return;
  const now = Date.now();
  crashes.push(now);
  if (crashes.filter((at) => now - at < 5 * 60_000).length > 3) return;
  setTimeout(() => office?.webContents.reload(), 1000);
});

app.on('window-all-closed', () => app.quit());

// Every agent, the running project and what they started must end before the app does.
let ended = false;
let ending = false;
app.on('before-quit', (event) => {
  if (ended || (!engine && !ending)) return;
  event.preventDefault();
  // asked again meanwhile, by the user or an installer: the first time goes on
  if (ending || !engine) return;
  ending = true;
  const closing = engine;
  chrome?.close();
  engine = undefined;
  // neither waits for the other: a fault in one must not keep the other's programs alive
  void Promise.allSettled([closing.then((it) => it.close()), browser?.close()]).then((all) => { for (const one of all) if (one.status === 'rejected') console.error(String(one.reason)); }).then(() => updates?.leave()).finally(() => {
    ended = true;
    app.quit();
  });
});
