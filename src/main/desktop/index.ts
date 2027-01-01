// The windows of this computer as the engine sees them: the program that reads and uses them, and our own windows, which
// nobody gets to see.
import { app, BrowserWindow, nativeImage } from 'electron';
import { basename, join } from 'node:path';
import { Failed, type Box, type Desktop, type Screen, type Win } from '../../engine/desktop';
import type { Deed, Item } from '../../engine/desktop-rules';
import { DESKTOP_TOOL } from '../../shared/desktop-tool';
import { itemsOf, screensOf, WindowTool, windowsOf } from './tool';

const WIDEST = 1280;
const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

/** Makes a picture small, and grey where nobody may look. The boxes are in points of the picture itself. */
export function covered(data: unknown, boxes: (size: { width: number; height: number }) => Box[]): string {
  let image = nativeImage.createFromBuffer(Buffer.from(typeof data === 'string' ? data : '', 'base64'));
  if (image.isEmpty()) throw new Failed('No picture came of it.');
  const size = image.getSize(), dark = boxes(size);
  if (dark.length) {
    const dots = image.toBitmap(), line = dots.length / size.height;
    for (const one of dark) {
      const from = Math.max(0, Math.floor(one.x)), to = Math.min(size.width, Math.ceil(one.x + one.width));
      for (let y = Math.max(0, Math.floor(one.y)); y < Math.min(size.height, Math.ceil(one.y + one.height)); y++) if (to > from) dots.fill(0x55, y * line + from * 4, y * line + to * 4);
    }
    image = nativeImage.createFromBitmap(dots, size);
  }
  return (size.width > WIDEST ? image.resize({ width: WIDEST }) : image).toJPEG(75).toString('base64');
}

export class Windows implements Desktop {
  private readonly tool: WindowTool;
  point?: Desktop['point'];

  constructor(data: string) {
    this.tool = new WindowTool(join(app.isPackaged ? process.resourcesPath : join(app.getAppPath(), 'out'), 'desktop', DESKTOP_TOOL.file), join(data, 'desktop'));
    this.tool.empty();
  }

  async windows(stop: AbortSignal): Promise<Win[]> {
    const mine = new Set(app.getAppMetrics().map((one) => one.pid)), file = basename(process.execPath).toLowerCase();
    return windowsOf(await this.tool.call(['list-windows'], stop), (program, pid) => mine.has(pid) || program.toLowerCase() === file);
  }
  async screens(stop: AbortSignal): Promise<Screen[]> { return screensOf(await this.tool.call(['list-displays'], stop)); }
  async items(window: Win, stop: AbortSignal): Promise<{ items: Item[]; whole: boolean }> {
    return itemsOf(await this.tool.call(['snapshot', '--window-id', window.id, '--include-bounds', '--max-depth', '40', '--timeout-ms', '8000'], stop, { ms: 20_000 }));
  }

  async picture(window: Win, dark: Box[], stop: AbortSignal): Promise<string> {
    const answer = await this.tool.call(['screenshot', '--window-id', window.id], stop);
    // the picture has no invisible border at the sides and below, which the frame of the window counts
    return covered((answer['data'] as { data?: unknown }).data, ({ width }) => {
      const side = Math.max(0, (window.box.width - width) / 2);
      return dark.map((one) => ({ x: one.x - window.box.x - side - 4, y: one.y - window.box.y - 4, width: one.width + 8, height: one.height + 8 }));
    });
  }

  async screen(screen: Screen, dark: (windows: Win[]) => Win[], stop: AbortSignal): Promise<string> {
    const display = screensOf(await this.tool.call(['list-displays'], stop))[screen.number];
    if (!display) throw new Failed('There is no such screen.');
    // Windows leaves these out of every picture as long as this is on, so what lies behind them is seen
    const own = BrowserWindow.getAllWindows().filter((one) => !one.isDestroyed() && one.isVisible() && !one.isContentProtected());
    for (const one of own) one.setContentProtection(true);
    try {
      await wait(150);
      const mine = new Set(app.getAppMetrics().map((one) => one.pid));
      // another office is not ours to hide, so it is painted over like the ones nobody may see
      const closed = (windows: Win[]): Win[] => [...dark(windows), ...windows.filter((one) => one.ours && !mine.has(Number(one.process.split(' ')[0])))];
      const before = closed(await this.windows(stop));
      const answer = await this.tool.call(['screenshot', '--screen', String(screen.number)], stop);
      const after = closed(await this.windows(stop));
      return covered((answer['data'] as { data?: unknown }).data, ({ width }) => {
        const scale = width / display.box.width;
        return [...before, ...after].filter((one) => !one.low).map(({ box }) => ({ x: (box.x - display.box.x) * scale, y: (box.y - display.box.y) * scale, width: box.width * scale, height: box.height * scale }));
      });
    } finally { for (const one of own) if (!one.isDestroyed()) one.setContentProtection(false); }
  }

  async act(item: Item, deed: Deed, text: string, stop: AbortSignal): Promise<void> {
    const may = (action: string): boolean => item.actions.includes(action);
    const no = (): never => { throw new Failed(`A ${item.role} cannot be used in this way without taking the mouse or the focus of the CEO. ${item.actions.length ? 'Try another element, or tell' : 'Tell'} the CEO where to press.`); };
    const call = (args: string[], input?: string): Promise<unknown> => this.tool.call(args, stop, { ...(input !== undefined && { input }) });
    switch (deed) {
      case 'press': await (may('Click') || may('Toggle') ? call(['click', item.ref]) : may('Select') ? call(['click', item.ref]) : no()); return;
      // the words go in by the input and not by the arguments, which every program of this computer can read
      case 'write': await (may('SetValue') ? call(['set-value', item.ref, '--stdin'], text) : no()); return;
      // after "--" nothing counts as a switch of the program, whatever an employee writes
      case 'choose': await (text ? may('Select') ? call(['select', '--', item.ref, text]) : no() : may('Click') || may('Select') ? call(['click', item.ref]) : no()); return;
      case 'tick': case 'untick': await (may('Toggle') ? call([deed === 'tick' ? 'check' : 'uncheck', item.ref]) : no()); return;
      case 'open': case 'close': await (may('Expand') ? call([deed === 'open' ? 'expand' : 'collapse', item.ref]) : no()); return;
      case 'scroll': await (may('Scroll') ? call(['scroll', item.ref, '--direction', text === 'up' ? 'up' : 'down', '--amount', '5']) : no());
    }
  }
  async launch(program: string, stop: AbortSignal): Promise<void> { await this.tool.call(['launch', `--app=${program}`], stop, { ms: 30_000 }); }
  rest(): void { this.tool.rest(); }
}
