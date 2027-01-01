// The mouse of an employee over a window of this computer: the same picture as in the pages, in a transparent window of our
// own. Every click goes through it, it takes no focus, and it is in no picture. Nobody waits for it.
import { BrowserWindow, screen } from 'electron';
import type { Box } from '../../engine/desktop';
import { helpers } from '../browser/pick';
import { paths, pointer, type Look, type Spot } from '../browser/pointer';

const PAGE = `data:text/html,${encodeURIComponent('<!doctype html><html><body></body></html>')}`;
const SCRIPT = `globalThis.mouse=(${pointer.toString()})((${helpers.toString()})(),(${paths.toString()})());0`;
/** Nobody used it for so long: it goes. */
const IDLE = 4500;

class Glass {
  private readonly window: BrowserWindow;
  private readonly ready: Promise<unknown>;
  private idle: NodeJS.Timeout | undefined;
  private last: Spot | null = null;

  constructor(gone: () => void) {
    this.window = new BrowserWindow({
      show: false, frame: false, transparent: true, hasShadow: false, resizable: false, movable: false, minimizable: false, maximizable: false, focusable: false, skipTaskbar: true, alwaysOnTop: true, title: '', roundedCorners: false,
      webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false },
    });
    this.window.setIgnoreMouseEvents(true);
    this.window.setContentProtection(true);
    this.window.on('closed', () => { clearTimeout(this.idle); gone(); });
    this.ready = this.window.loadURL(PAGE).then(() => this.run(SCRIPT));
  }
  get id(): string { return this.window.isDestroyed() ? '' : `w-${this.window.getNativeWindowHandle().readUInt32LE(0)}`; }
  private run(script: string): Promise<unknown> { return this.window.isDestroyed() ? Promise.resolve(null) : this.window.webContents.executeJavaScript(script); }

  async go(look: Look, frame: Box, at: Spot, sign: string): Promise<void> {
    clearTimeout(this.idle);
    this.idle = setTimeout(() => this.end(), IDLE);
    await this.ready;
    if (this.window.isDestroyed()) return;
    const box = screen.screenToDipRect(null, { x: Math.round(frame.x), y: Math.round(frame.y), width: Math.round(frame.width), height: Math.round(frame.height) });
    const by = box.width / frame.width || 1, to = { x: (at.x - frame.x) * by, y: (at.y - frame.y) * by };
    this.window.setBounds(box);
    if (!this.window.isVisible()) this.window.showInactive();
    const gone = await this.run(`mouse.go(${JSON.stringify(look)},${JSON.stringify(to)},${JSON.stringify(this.last)})`) as { ms: number } | null;
    this.last = to;
    if (gone && sign) setTimeout(() => void this.run(`mouse.sign(${JSON.stringify(sign)})`).catch(() => {}), gone.ms);
  }
  end(): void { clearTimeout(this.idle); if (!this.window.isDestroyed()) this.window.destroy(); }
}

export class Pointers {
  private readonly all = new Map<string, Glass>();
  /** One for each employee. What goes wrong here is only a missing picture. */
  show(key: string, look: Look, frame: Box, at: Spot, sign: string): void {
    if (!look.colour) return;
    try {
      let one = this.all.get(key);
      if (!one) { one = new Glass(() => this.all.delete(key)); this.all.set(key, one); }
      void one.go(look, frame, at, sign).catch(() => {});
    } catch { /* then it is not seen */ }
  }
  /** As the list of windows calls them. */
  ids(): string[] { return [...this.all.values()].map((one) => one.id); }
  end(): void { for (const one of [...this.all.values()]) one.end(); }
}
