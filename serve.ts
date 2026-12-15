// Twin Lanterns — local development server (not part of the game itself).
//
// Rewritten in the post-opening session on 15 December 2026.
//
// Serves the static files under game/ so the game, the screenshot tool
// and the QA playthrough can all run against http://localhost:8092/.
//   node serve.ts            # default port 8092
//   node serve.ts --port 9000
//
// Deliberately minimal: no directory listing, no caching headers, and
// any path that would escape game/ is refused. Node 22 standard library
// only; the game itself makes no network requests at all.

import { createReadStream, statSync } from 'node:fs';
import { createServer, type ServerResponse } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Absolute path of the game/ directory next to this file. */
const GAME_ROOT = resolve(fileURLToPath(new URL('./game', import.meta.url)));

const DEFAULT_PORT = 8092;

/** Content types for the handful of file kinds the game ships. */
const CONTENT_TYPES = new Map<string, string>([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.svg', 'image/svg+xml'],
  ['.txt', 'text/plain; charset=utf-8'],
]);

/** Read --port from the command line, falling back to the default. */
function requestedPort(argv: string[]): number {
  const flagAt = argv.indexOf('--port');
  if (flagAt === -1) return DEFAULT_PORT;
  const value = Number(argv[flagAt + 1]);
  const usable = Number.isInteger(value) && value > 0 && value < 65536;
  return usable ? value : DEFAULT_PORT;
}

function refuse(response: ServerResponse, status: number, text: string): void {
  response.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' });
  response.end(text);
}

const port = requestedPort(process.argv.slice(2));

createServer((request, response) => {
  // Parse and decode the path; malformed escapes are a client error.
  let pathname: string;
  try {
    pathname = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
  } catch {
    refuse(response, 400, 'bad request');
    return;
  }

  // Directory requests mean that directory's index page.
  if (pathname.endsWith('/')) pathname += 'index.html';

  // Resolve inside game/ and refuse anything that climbs out of it.
  const filePath = resolve(join(GAME_ROOT, normalize(pathname)));
  if (filePath !== GAME_ROOT && !filePath.startsWith(GAME_ROOT + sep)) {
    refuse(response, 403, 'forbidden');
    return;
  }

  let size: number;
  try {
    const stats = statSync(filePath);
    if (!stats.isFile()) throw new Error('not a regular file');
    size = stats.size;
  } catch {
    refuse(response, 404, 'not found');
    return;
  }

  response.writeHead(200, {
    'content-type': CONTENT_TYPES.get(extname(filePath)) ?? 'application/octet-stream',
    'content-length': size,
  });
  createReadStream(filePath).pipe(response);
}).listen(port, () => {
  console.log(`Twin Lanterns dev server: http://localhost:${port}/`);
});
