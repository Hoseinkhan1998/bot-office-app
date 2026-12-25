// Records a window as it is painted: every picture with its time, so that a film can be cut and sped up afterwards.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export async function screencast(page, folder, quality = 90) {
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  const cdp = await page.context().newCDPSession(page);
  const frames = [];
  cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    void cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
    const file = resolve(join(folder, `${String(frames.length).padStart(6, '0')}.jpg`));
    writeFileSync(file, Buffer.from(data, 'base64'));
    frames.push({ file, at: metadata.timestamp * 1000 });
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 });
  return { frames, stop: async () => { await cdp.send('Page.stopScreencast'); await cdp.detach(); return frames; } };
}
