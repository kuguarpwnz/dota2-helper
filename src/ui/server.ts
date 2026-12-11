import crypto from 'node:crypto';
import { once } from 'node:events';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { BuildSuggestions } from '../algorithms/build-order.ts';
import type { CounterSuggestions } from '../algorithms/stats-and-counters.ts';
import type { Hero } from '../data/heroes.ts';
import type { Item } from '../data/items.ts';
import { parseStratzToken, type StratzStatus } from '../data/stratz.ts';
import type { MatchState } from '../gsi/match.ts';
import { isJsonObject } from '../gsi/snapshot.ts';
import { parseSetupAction, type MatchSetup, type SetupAction } from '../match-setup/match-setup.ts';
import { parseOnboardingAction, type Onboarding, type OnboardingAction } from '../onboarding/onboarding.ts';
import { readBody } from '../read-body.ts';
import { PAGE_CSP } from './page.ts';

// The build and counters are undefined until your hero and its item stats are known.
export type CurrentState = {
  match: MatchState;
  setup: MatchSetup;
  stratz: StratzStatus;
  build: BuildSuggestions | undefined;
  counters: CounterSuggestions | undefined;
  onboarding: Onboarding;
};
export type PageState = CurrentState & { serverTime: number };
export type UiServer = { port: number; publish(): void; close(): Promise<void> };

const LISTEN_HOST = '0.0.0.0';
const COOKIE_NAME = 'dota2_helper_key';
const HEARTBEAT_MS = 10_000;
const MAX_SETUP_BODY_BYTES = 16 * 1024;
const MAX_TOKEN_BODY_BYTES = 8 * 1024;
const MAX_ONBOARDING_BODY_BYTES = 1024;
const BAD_TOKEN = 'That does not look like a STRATZ token. Copy it again from stratz.com/api.';
const HTML = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' };
const JSON_TYPE = 'application/json';
const LIST_HEADERS = { 'content-type': JSON_TYPE, 'cache-control': 'no-cache' };
const ROUTES = new Set([
  'GET /',
  'GET /events',
  'GET /heroes.json',
  'GET /items.json',
  'POST /setup',
  'POST /stratz-token',
  'DELETE /stratz-token',
  'POST /onboarding',
]);

const UNAUTHORIZED_PAGE = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>dota2-helper</title></head>
<body style="font: 16px system-ui, sans-serif; background: #121417; color: #e6e6e6; padding: 1rem;">
<p>Open the link or scan the QR code shown in the dota2-helper terminal on the PC.</p>
</body>
</html>
`;

export async function startUiServer(options: {
  port: number;
  key: string;
  page: () => string;
  heroes: Hero[];
  items: Item[];
  current: () => CurrentState;
  changeSetup: (action: SetupAction) => { setup: MatchSetup } | { error: string };
  setStratzToken: (token: string | undefined) => Promise<{ stratz: StratzStatus } | { error: string }>;
  onboardingAction: (action: OnboardingAction) => void;
  // True when a remote (non-PC) address opened the page, for the first time.
  onRemotePageOpen: () => boolean;
}): Promise<UiServer> {
  const key = Buffer.from(options.key);
  const heroesJson = JSON.stringify(options.heroes);
  const itemsJson = JSON.stringify(options.items);
  const streams = new Set<http.ServerResponse>();

  const isKey = (given: string | null | undefined) => {
    if (typeof given !== 'string') return false;
    const givenBytes = Buffer.from(given);
    return givenBytes.length === key.length && crypto.timingSafeEqual(givenBytes, key);
  };

  const toEvent = () => {
    const state: PageState = { ...options.current(), serverTime: Date.now() };
    return `data: ${JSON.stringify(state)}\n\n`;
  };

  const broadcast = () => {
    const event = toEvent();
    for (const stream of streams) stream.write(event);
  };

  function openStream(res: http.ServerResponse): void {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
    res.write(`retry: 2000\n${toEvent()}`);
    streams.add(res);
    res.on('close', () => streams.delete(res));
  }

  async function handleSetup(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    if (!isJsonRequest(req)) return send(res, 415);
    if (!isSameOrigin(req.headers.origin, req.headers.host)) return send(res, 403);
    const body = await readBody(req, MAX_SETUP_BODY_BYTES);
    if (body === undefined) return send(res, 413);
    const action = parseSetupAction(parseJson(body.toString('utf8')));
    const result = action === undefined ? { error: 'The app did not understand that change.' } : options.changeSetup(action);
    if ('setup' in result) broadcast();
    sendJson(res, 'setup' in result ? 200 : 400, result);
  }

  async function handleOnboarding(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    if (!isJsonRequest(req)) return send(res, 415);
    if (!isSameOrigin(req.headers.origin, req.headers.host)) return send(res, 403);
    const body = await readBody(req, MAX_ONBOARDING_BODY_BYTES);
    if (body === undefined) return send(res, 413);
    const action = parseOnboardingAction(parseJson(body.toString('utf8')));
    if (action === undefined) return sendJson(res, 400, { error: 'The app did not understand that action.' });
    options.onboardingAction(action);
    broadcast();
    sendJson(res, 200, { ok: true });
  }

  async function handleStratzToken(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    if (!isSameOrigin(req.headers.origin, req.headers.host)) return send(res, 403);
    let token: string | undefined;
    if (req.method === 'POST') {
      if (!isJsonRequest(req)) return send(res, 415);
      const body = await readBody(req, MAX_TOKEN_BODY_BYTES);
      if (body === undefined) return send(res, 413);
      const raw = parseJson(body.toString('utf8'));
      token = parseStratzToken(isJsonObject(raw) ? raw.token : undefined);
      if (token === undefined) return sendJson(res, 400, { error: BAD_TOKEN });
    }
    const result = await options.setStratzToken(token);
    if ('error' in result) return sendJson(res, 422, result);
    broadcast();
    sendJson(res, 200, result);
  }

  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const route = `${req.method} ${url.pathname}`;
    if (!ROUTES.has(route)) return send(res, 404);
    if (route === 'GET /' && url.searchParams.has('key')) {
      if (!isKey(url.searchParams.get('key'))) return send(res, 401, UNAUTHORIZED_PAGE, HTML);
      return send(res, 303, '', {
        location: '/',
        'set-cookie': `${COOKIE_NAME}=${options.key}; HttpOnly; SameSite=Lax; Path=/; Max-Age=31536000`,
      });
    }
    if (!isKey(cookieValue(req.headers.cookie, COOKIE_NAME))) return send(res, 401, UNAUTHORIZED_PAGE, HTML);
    switch (route) {
      case 'GET /events':
        if (!isLoopback(req.socket.remoteAddress) && options.onRemotePageOpen()) broadcast();
        return openStream(res);
      case 'GET /heroes.json':
        return send(res, 200, heroesJson, LIST_HEADERS);
      case 'GET /items.json':
        return send(res, 200, itemsJson, LIST_HEADERS);
      case 'POST /setup':
        return void handleSetup(req, res).catch(() => send(res, 500));
      case 'POST /onboarding':
        return void handleOnboarding(req, res).catch(() => send(res, 500));
      case 'POST /stratz-token':
      case 'DELETE /stratz-token':
        return void handleStratzToken(req, res).catch(() => send(res, 500));
      default:
        return send(res, 200, options.page(), { ...HTML, 'content-security-policy': PAGE_CSP });
    }
  });

  server.listen(options.port, LISTEN_HOST);
  await once(server, 'listening');
  const heartbeat = setInterval(broadcast, HEARTBEAT_MS);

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

function isJsonRequest(req: http.IncomingMessage): boolean {
  return req.headers['content-type']?.split(';')[0].trim().toLowerCase() === JSON_TYPE;
}

function isLoopback(address: string | undefined): boolean {
  return address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1';
}

function isSameOrigin(origin: string | undefined, host: string | undefined): boolean {
  if (origin === undefined) return true;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function cookieValue(header: string | undefined, name: string): string | undefined {
  for (const pair of header?.split(';') ?? []) {
    const separator = pair.indexOf('=');
    if (separator !== -1 && pair.slice(0, separator).trim() === name) return pair.slice(separator + 1).trim();
  }
  return undefined;
}

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  send(res, status, JSON.stringify(body), { 'content-type': JSON_TYPE });
}

function send(res: http.ServerResponse, status: number, body = '', headers: http.OutgoingHttpHeaders = {}): void {
  if (res.headersSent) return;
  res.writeHead(status, headers).end(body);
}
