// Starts the built app with the simulated team for the checks of the screens.
import { _electron as electron } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { desk } from './desk.mjs';
import './shortcuts.mjs';

/** `fresh` empties the office first. The folder dialog answers with `project`. `scale` null: as the screens really are. */
export async function start({ data = 'out/e2e', fresh = true, simulated = true, project, size = [1920, 1080], env = {}, args = [], theme = 'light', scale = 1 } = {}) {
  const folder = resolve(data);
  if (fresh) {
    if (!folder.startsWith(resolve('out'))) throw new Error('Only folders under out/ are emptied.');
    rmSync(folder, { recursive: true, force: true });
  }
  mkdirSync(folder, { recursive: true });
  const work = project ?? join(folder, 'shop');
  mkdirSync(work, { recursive: true });
  const app = await electron.launch({
    // Playwright pretends a light system unless told not to
    colorScheme: null,
    args: ['.', ...(scale ? [`--force-device-scale-factor=${scale}`] : []), ...args],
    env: { ...process.env, BOT_OFFICE_DEBUG: '1', BOT_OFFICE_DATA: folder, BOT_OFFICE_THEME: theme, ...(simulated && { BOT_OFFICE_SIMULATED: '1' }), ...env },
  });
  const page = await app.firstWindow();
  const problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  // a renderer that ended by itself: why
  await app.evaluate(({ app: own }) => { globalThis.gone = []; own.on('render-process-gone', (_event, _contents, why) => globalThis.gone.push(why)); own.on('child-process-gone', (_event, why) => globalThis.gone.push(why)); });
  page.on('crash', () => void app.evaluate(() => globalThis.gone).then((why) => console.log('the window crashed', data, JSON.stringify(why)), () => {}));
  page.on('console', (message) => { if (message.type() === 'error') problems.push(message.text()); });
  await app.evaluate(({ BrowserWindow, dialog }, { folder: picked, size: [w, h] }) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [picked] });
    BrowserWindow.getAllWindows()[0].setContentSize(w, h);
  }, { folder: work, size });
  await page.waitForFunction(() => window.officeDebug || document.querySelector('.status button'), null, { timeout: 30000 });
  await desk(page);
  return { app, page, problems, work, folder };
}

/** The state with all work: by itself it names only what is open or ended in the last minute, so on a slow computer the list gets shorter. */
export const wholeState = (page) => page.evaluate(async () => { const state = await window.desk.state(); return { ...state, tasks: (await window.desk.tasks?.()) ?? state.tasks }; });
/** The work that was not there when `known` was taken, whatever else ended or left the list since. */
export const idsOf = (state) => new Set(state.tasks.map((one) => one.id));
export const newIn = (state, known) => state.tasks.find((one) => !known.has(one.id));

/** The notes of the project: in the head of the large and of a new chat, otherwise in the menu of the chat's name. */
export async function openNotes(page) {
  const own = page.locator('.chat > header [data-do=notes]');
  if (await own.count()) return own.click();
  await page.locator('.chat .titled').click();
  await page.locator('.little [data-do=notes]').click();
}

/** Waits until the engine's state passes a test. Playwright's own `waitForFunction` does not wait for a promise. */
export async function untilState(page, test, ms = 30000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (test(await wholeState(page))) return;
    await page.waitForTimeout(150);
  }
  throw new Error(`The office did not get there: ${test}`);
}

/** Keeps a picture of the window every quarter of a second; the returned function makes a clip of them, `speed` times faster. */
export async function record(app, frames) {
  rmSync(frames, { recursive: true, force: true });
  mkdirSync(frames, { recursive: true });
  await app.evaluate(({ BrowserWindow }, folder) => {
    const fs = process.getBuiltinModule('node:fs');
    let count = 0;
    let busy = false;
    globalThis.recording = setInterval(async () => {
      if (busy) return;
      busy = true;
      try {
        const picture = await BrowserWindow.getAllWindows()[0].webContents.capturePage();
        fs.writeFileSync(`${folder}/${String(count++).padStart(5, '0')}.jpg`, picture.toJPEG(80));
      } finally { busy = false; }
    }, 250);
  }, resolve(frames));
  return async (file, speed = 1) => {
    await app.evaluate(() => clearInterval(globalThis.recording));
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-framerate', String(4 * speed), '-i', join(frames, '%05d.jpg'), '-vf', 'pad=ceil(iw/2)*2:ceil(ih/2)*2', '-r', '24', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '27', file]);
  };
}
