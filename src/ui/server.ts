import crypto from 'node:crypto';
import { once } from 'node:events';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { MatchState } from '../gsi/match.ts';
import { PAGE_CSP } from './page.ts';

export type PageState = { match: MatchState; serverTime: number };
export type UiServer = { port: number; publish(match: MatchState): void; close(): Promise<void> };

const LISTEN_HOST = '0.0.0.0';
const COOKIE_NAME = 'dota2_helper_key';
const HEARTBEAT_MS = 10_000;
const HTML = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' };

const UNAUTHORIZED_PAGE = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>dota2-helper</title></head>
<body style="font: 16px system-ui, sans-serif; background: #121417; color: #e6e6e6; padding: 1rem;">
<p>Open the link or scan the QR code shown in the dota2-helper terminal on the PC.</p>
</body>
</html>
`;

const toEvent = (match: MatchState) => {
  const state: PageState = { match, serverTime: Date.now() };
  return `data: ${JSON.stringify(state)}\n\n`;
};

export async function startUiServer(options: {
  port: number;
  key: string;
  page: () => string;
  currentMatch: () => MatchState;
}): Promise<UiServer> {
  const key = Buffer.from(options.key);
  const streams = new Set<http.ServerResponse>();

  const isKey = (given: string | null | undefined) => {
    if (typeof given !== 'string') return false;
    const givenBytes = Buffer.from(given);
    return givenBytes.length === key.length && crypto.timingSafeEqual(givenBytes, key);
  };

  const broadcast = (match: MatchState) => {
    const event = toEvent(match);
    for (const stream of streams) stream.write(event);
  };

  function openStream(res: http.ServerResponse): void {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
    res.write(`retry: 2000\n${toEvent(options.currentMatch())}`);
    streams.add(res);
    res.on('close', () => streams.delete(res));
  }

  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (req.method !== 'GET' || (url.pathname !== '/' && url.pathname !== '/events')) return send(res, 404);
    if (url.pathname === '/' && url.searchParams.has('key')) {
      if (!isKey(url.searchParams.get('key'))) return send(res, 401, UNAUTHORIZED_PAGE, HTML);
      return send(res, 303, '', {
        location: '/',
        'set-cookie': `${COOKIE_NAME}=${options.key}; HttpOnly; SameSite=Lax; Path=/; Max-Age=31536000`,
      });
    }
    if (!isKey(cookieValue(req.headers.cookie, COOKIE_NAME))) return send(res, 401, UNAUTHORIZED_PAGE, HTML);
    if (url.pathname === '/events') return openStream(res);
    send(res, 200, options.page(), { ...HTML, 'content-security-policy': PAGE_CSP });
  });

  server.listen(options.port, LISTEN_HOST);
  await once(server, 'listening');
  const heartbeat = setInterval(() => broadcast(options.currentMatch()), HEARTBEAT_MS);

  return {
    port: (server.address() as AddressInfo).port,
    publish: broadcast,
    close: () =>
      new Promise((resolve, reject) => {
        clearInterval(heartbeat);
        for (const stream of streams) stream.end();
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeAllConnections();
      }),
  };
}

function cookieValue(header: string | undefined, name: string): string | undefined {
  for (const pair of header?.split(';') ?? []) {
    const separator = pair.indexOf('=');
    if (separator !== -1 && pair.slice(0, separator).trim() === name) return pair.slice(separator + 1).trim();
  }
  return undefined;
}

function send(res: http.ServerResponse, status: number, body = '', headers: http.OutgoingHttpHeaders = {}): void {
  res.writeHead(status, headers).end(body);
}
