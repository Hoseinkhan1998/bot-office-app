// Writes down which npm packages really end up in a part of the app, for the notices.
import { mkdirSync, writeFileSync } from 'node:fs';

/** The folder of the package a module belongs to. */
const packageOf = (id) => /^\0?(.*[\\/]node_modules[\\/](?:@[^\\/]+[\\/])?[^\\/?]+)[\\/]/.exec(id)?.[1]?.replaceAll('\\', '/');

export const shipped = (part) => ({
  name: 'shipped-packages',
  generateBundle(_options, bundle) {
    const found = new Set();
    for (const one of Object.values(bundle)) {
      if (one.type === 'chunk') for (const [id, { renderedLength }] of Object.entries(one.modules)) if (renderedLength > 0) found.add(packageOf(id));
    }
    // the code of a style sheet does not count as code
    for (const id of this.getModuleIds()) if (/\.css(?:$|\?)/.test(id)) found.add(packageOf(id));
    found.delete(undefined);
    mkdirSync('out/shipped', { recursive: true });
    writeFileSync(`out/shipped/${part}.json`, JSON.stringify([...found].sort(), null, 1));
  },
});
