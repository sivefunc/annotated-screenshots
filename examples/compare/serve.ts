/**
 * Stands in for your app with both versions running: one page at /before/, with
 * the bug, and at /after/, without it. In your project it would be your own
 * servers, each on its port.
 */
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

const PAGE = new URL('./chat.html', import.meta.url);

/** Port 0 takes a free one. */
export async function serve(port = 0): Promise<{ url: string; close: () => void }> {
  const server = createServer((request, response) => {
    const isPage = /^\/(before|after)\//.test(request.url ?? '');
    response.writeHead(isPage ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' });
    void readFile(PAGE).then((page) => response.end(isPage ? page : 'Not here'));
  });
  await new Promise<void>((done) => server.listen(port, '127.0.0.1', done));
  const { port: taken } = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${taken}`, close: () => server.close() };
}
