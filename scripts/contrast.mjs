// Measures what is really drawn: every text of the window against what lies under it (at least 4.5 to 1), and the borders
// and signs that carry a meaning (at least 3 to 1).

/** The weak places of the page as it stands now. */
export const faults = (page) => page.evaluate(() => {
  const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const known = new Map();
  const rgba = (color) => {
    if (!known.has(color)) {
      canvas.clearRect(0, 0, 1, 1);
      canvas.fillStyle = color;
      canvas.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = canvas.getImageData(0, 0, 1, 1).data;
      known.set(color, [r, g, b, a / 255]);
    }
    return known.get(color);
  };
  const over = ([r, g, b, a], under) => [r * a + under[0] * (1 - a), g * a + under[1] * (1 - a), b * a + under[2] * (1 - a), 1];
  const light = ([r, g, b]) => { const [x, y, z] = [r, g, b].map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)); return 0.2126 * x + 0.7152 * y + 0.0722 * z; };
  const ratio = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  /** The colours under an element; over the office both the brightest and the darkest picture count. */
  const under = (element) => {
    const layers = [];
    for (let at = element; at; at = at.parentElement) {
      const color = rgba(getComputedStyle(at).backgroundColor);
      if (color[3] > 0) layers.push(color);
      if (color[3] === 1) break;
    }
    const solid = layers.at(-1)?.[3] === 1;
    return (solid ? [layers.pop()] : [[255, 255, 255, 1], [0, 0, 0, 1]]).map((ground) => layers.reduceRight((below, layer) => over(layer, below), ground));
  };
  const opacity = (element) => { let all = 1; for (let at = element; at; at = at.parentElement) all *= Number(getComputedStyle(at).opacity); return all; };
  const top = [...document.querySelectorAll('dialog[open]')].at(-1);
  const seen = (element) => {
    if (top && !top.contains(element)) return false;
    if (!element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
    const box = element.getBoundingClientRect();
    return box.width > 1 && box.height > 1 && box.right > 0 && box.bottom > 0 && box.left < innerWidth && box.top < innerHeight;
  };
  const idle = (element) => element.closest(':disabled, [aria-disabled=true], .face, .panel, .mirror, canvas') !== null;
  const found = new Set();
  const tell = (element, kind, value) => found.add(`${kind} ${value.toFixed(2)} ${element.tagName.toLowerCase()}.${[...element.classList].join('.')} in .${element.parentElement?.className?.baseVal ?? element.parentElement?.className} "${(element.textContent ?? '').trim().slice(0, 24)}"`);
  const walker = document.createTreeWalker(document.querySelector('.app') ?? document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const element = node.parentElement;
    if (!node.data.trim() || !seen(element) || idle(element) || ['STYLE', 'SCRIPT', 'OPTION'].includes(element.tagName)) continue;
    const share = opacity(element);
    for (const ground of under(element)) {
      const ink = rgba(getComputedStyle(element).color);
      const value = ratio(over([ink[0], ink[1], ink[2], ink[3] * share], ground), ground);
      if (value < 4.5) tell(element, 'text', value);
    }
  }
  for (const element of document.querySelectorAll('.app input:not([type=checkbox]), .app textarea, .app select, .app .box, .app .icon, .pulse, .chats i')) {
    if (!seen(element) || idle(element)) continue;
    const style = getComputedStyle(element);
    const sign = element.matches('.icon');
    const spot = element.matches('.pulse, .chats i');
    if (!sign && !spot && parseFloat(style.borderTopWidth) === 0) continue;
    const share = element.matches('.pulse') ? 1 : opacity(element);
    if (share < 0.05) continue;
    for (const ground of under(element.parentElement)) {
      const ink = rgba(sign ? style.color : spot && !parseFloat(style.borderTopWidth) ? style.backgroundColor : style.borderTopColor);
      const value = ratio(over([ink[0], ink[1], ink[2], ink[3] * share], ground), ground);
      if (value < 3) tell(element, sign ? 'sign' : spot ? 'mark' : 'border', value);
    }
  }
  return [...found];
});
