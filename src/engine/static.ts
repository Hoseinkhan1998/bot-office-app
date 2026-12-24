import { createReadStream, realpathSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, sep } from 'node:path';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif', '.ico': 'image/x-icon',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.wasm': 'application/wasm', '.pdf': 'application/pdf', '.xml': 'application/xml',
};

/** The file a request may read, or null. Nothing outside the folder, also not through a link, and nothing hidden such as `.env` or `.git`. */
export function fileFor(folder: string, path: string): string | null {
  let wanted: string;
  try { wanted = decodeURIComponent(path.split(/[?#]/)[0]!); } catch { return null; }
  // a colon would name a stream or a drive
  if (/[\\:\0]/.test(wanted) || wanted.split('/').some((part) => part.startsWith('.') || /[. ]$/.test(part))) return null;
  try {
    const root = realpathSync.native(folder);
    let file = realpathSync.native(join(root, wanted));
    if (statSync(file).isDirectory()) file = realpathSync.native(join(file, 'index.html'));
    // the short name of a hidden file on Windows (ENV~1) becomes its real one here
    if (!file.startsWith(root.endsWith(sep) ? root : root + sep) || file.slice(root.length).split(sep).some((part) => part.startsWith('.'))) return null;
    return statSync(file).isFile() ? file : null;
  } catch { return null; }
}

/** Serves the pages of one folder to this computer only. */
export async function serveFolder(folder: string): Promise<{ address: string; close: () => Promise<void> }> {
  const server = createServer((request, response) => {
    const { port } = server.address() as AddressInfo;
    const refuse = (code: number): void => { response.writeHead(code, { 'content-type': 'text/plain' }).end(String(code)); };
    // another site must not read it by giving itself the address of this computer
    if (![`localhost:${port}`, `127.0.0.1:${port}`].includes(request.headers.host ?? '')) return refuse(403);
    if (request.method !== 'GET' && request.method !== 'HEAD') return refuse(405);
    const file = fileFor(folder, request.url ?? '/');
    if (!file) return refuse(404);
    response.writeHead(200, { 'content-type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'cross-origin-resource-policy': 'same-origin' });
    if (request.method === 'HEAD') return void response.end();
    createReadStream(file).on('error', () => response.destroy()).pipe(response);
  });
  await new Promise<void>((done, fail) => { server.once('error', fail); server.listen(0, '127.0.0.1', done); });
  return {
    address: `http://localhost:${(server.address() as AddressInfo).port}/`,
    close: () => new Promise((done) => { server.close(() => done()); server.closeAllConnections(); }),
  };
}
