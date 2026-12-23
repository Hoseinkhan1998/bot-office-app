// Renders the camera at every extreme with a magenta background and counts the
// pixels where that background shows through (i.e. the edge of the set).
import { _electron as electron } from '@playwright/test';

const app = await electron.launch({
  args: ['.', '--force-device-scale-factor=1'],
  env: { ...process.env, BOT_OFFICE_DEBUG: '1' },
});
const page = await app.firstWindow();
await page.waitForFunction(() => window.officeDebug, null, { timeout: 30000 });
await page.waitForTimeout(2000);
await page.evaluate(() => window.officeDebug.setBackground('#ff00ff'));

const holes = async () => {
  const png = (await page.screenshot()).toString('base64');
  return app.evaluate(({ nativeImage }, data) => {
    const pixels = nativeImage.createFromBuffer(Buffer.from(data, 'base64')).toBitmap();
    let count = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const [b, g, r] = [pixels[i], pixels[i + 1], pixels[i + 2]];
      if (r > 110 && b > 110 && g < 0.3 * Math.min(r, b)) count++;
    }
    return count;
  }, png);
};

let worst = 0;
let cases = 0;
for (const [width, height] of [[1536, 1024], [1920, 1080], [2560, 1080], [1000, 1000]]) {
  await app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0].setContentSize(...size), [width, height]);
  await page.waitForTimeout(600);
  const actual = await page.evaluate(() => [innerWidth, innerHeight]);
  for (const azimuth of [-9, 0, 9]) {
    for (const lift of [-9, 0, 9]) {
      for (const [zoom, pan] of [[1, 0], [4, -1], [4, 1]]) {
        const view = { azimuth, lift, zoom, centerU: 768 + pan * 1e5, centerV: 512 + pan * 1e5 };
        const applied = await page.evaluate((v) => window.officeDebug.setView(v), view);
        await page.waitForTimeout(80);
        const count = await holes();
        cases++;
        worst = Math.max(worst, count);
        if (count > 0) console.log(`HOLE ${actual} az=${applied.azimuth} lift=${applied.lift} zoom=${zoom} pan=${pan}: ${count} px`);
      }
    }
  }
  console.log(`checked ${actual.join('x')}`);
}
// The detector must be able to see the background, or a clean result means nothing.
await page.evaluate(() => window.officeDebug.setView({}));
await page.evaluate(() => window.officeDebug.hideSet(true));
await page.waitForTimeout(400);
console.log(`control with the set hidden: ${await holes()} magenta px`);
console.log(`${cases} views, worst hole: ${worst} px`);
await app.close();
process.exit(worst > 0 ? 1 : 0);
