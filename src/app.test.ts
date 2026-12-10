import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { startApp, type App } from './app.ts';
import type { MatchState } from './gsi/match.ts';
import { replayRecording } from './gsi/replay.ts';
import { appDataDir, ensureSecret } from './setup/app-data.ts';
import type { Host } from './setup/host.ts';
import type { PageState } from './ui/server.ts';

const FIXTURE = path.join(import.meta.dirname, 'gsi', 'fixtures', 'synthetic-bot-match.jsonl');
const cleanups: (() => unknown)[] = [];

after(async () => {
  for (const cleanup of cleanups.reverse()) await cleanup();
});

type Interfaces = NodeJS.Dict<os.NetworkInterfaceInfo[]>;
type Started = { app: App; host: Host; token: string; uiKey: string; lines: string[]; opened: string[] };

function tempHome(): string {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'dota2-helper-app-test-'));
  cleanups.push(() => fs.rmSync(home, { recursive: true, force: true }));
  return home;
}

async function start(
  options: { record?: boolean; openBrowser?: boolean; interfaces?: Interfaces; home?: string } = {},
): Promise<Started> {
  const home = options.home ?? tempHome();
  const opened: string[] = [];
  const host: Host = {
    platform: 'darwin',
    homeDir: home,
    env: {},
    readWindowsSteamPath: () => undefined,
    openUrl: (url) => opened.push(url),
    networkInterfaces: () => options.interfaces ?? {},
  };
  const lines: string[] = [];
  const recordTo = options.record ? path.join(home, 'recordings') : undefined;
  const openBrowser = options.openBrowser ?? false;
  const app = await startApp({ host, port: 0, uiPort: 0, recordTo, openBrowser, log: (line) => lines.push(line) });
  cleanups.push(() => app.close());
  const dataDir = appDataDir(host);
  return { app, host, token: ensureSecret(dataDir, 'gsi-token'), uiKey: ensureSecret(dataDir, 'ui-key'), lines, opened };
}

const ipv4 = (address: string): os.NetworkInterfaceInfo => ({
  address,
  family: 'IPv4',
  internal: false,
  netmask: '255.255.255.0',
  mac: '00:00:00:00:00:00',
  cidr: `${address}/24`,
});

type Reply = { status: number; headers: http.IncomingHttpHeaders; body: string };

function request(
  port: number,
  options: { method?: string; path?: string; host?: string; body?: string; cookie?: string },
): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        method: options.method ?? 'GET',
        path: options.path ?? '/',
        headers: { host: options.host ?? `127.0.0.1:${port}`, ...(options.cookie === undefined ? {} : { cookie: options.cookie }) },
      },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk: string) => (body += chunk));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }));
      },
    );
    req.on('error', reject);
    req.end(options.body);
  });
}

const post = (port: number, body: unknown) =>
  request(port, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) });

async function debugState(port: number): Promise<MatchState> {
  const reply = await request(port, { path: '/debug/state' });
  assert.equal(reply.status, 200);
  return JSON.parse(reply.body) as MatchState;
}

const inProgress = {
  map: { matchid: '8123456789', clock_time: 61, game_state: 'DOTA_GAMERULES_STATE_GAME_IN_PROGRESS' },
  hero: { id: 1, name: 'npc_dota_hero_antimage', level: 2, alive: true },
};

describe('startApp', () => {
  test('with no Steam, logs the startup line, the steam-not-found lines, and the debug URL', async () => {
    const { app, host, lines } = await start();

    assert.match(lines[0], /^dota2-helper \d+\.\d+\.\d+ started on darwin, Node v\d+/);
    assert.equal(lines[1], 'Steam was not found.');
    assert.equal(lines[2], `Searched ${path.join(host.homeDir, 'Library', 'Application Support', 'Steam')}`);
    assert.ok(lines.includes(`Debug page: http://127.0.0.1:${app.port}/debug`));
  });

  test('a post with a bad or missing token answers 401 and leaves the state unchanged', async () => {
    const { app, token } = await start();
    const before = await debugState(app.port);

    assert.equal((await post(app.port, { ...inProgress, auth: { token: `${token.slice(1)}0` } })).status, 401);
    assert.equal((await post(app.port, { ...inProgress, auth: { token: 'short' } })).status, 401);
    assert.equal((await post(app.port, inProgress)).status, 401);
    assert.deepEqual(await debugState(app.port), before);
    assert.equal(before.phase, 'no-game');
  });

  test('a valid post answers 200, updates /debug/state, and logs the events', async () => {
    const { app, token, lines } = await start();

    assert.equal((await post(app.port, { ...inProgress, auth: { token } })).status, 200);

    const state = await debugState(app.port);
    assert.equal(state.phase, 'in-progress');
    assert.equal(state.matchId, '8123456789');
    assert.equal(state.snapshot?.hero?.name, 'antimage');
    assert.equal(typeof state.lastPostAt, 'number');
    assert.deepEqual(lines.slice(-2), ['Match 8123456789 started.', 'Phase is now in progress.']);
  });

  test('non-JSON answers 400 and a body over 1 MiB answers 413', async () => {
    const { app, token } = await start();

    assert.equal((await post(app.port, '{"auth": ')).status, 400);
    const tooLarge = JSON.stringify({ auth: { token }, padding: 'x'.repeat(1024 * 1024) });
    assert.equal((await post(app.port, tooLarge)).status, 413);
    assert.equal((await debugState(app.port)).lastPostAt, undefined);
  });

  test('GET routes answer 403 for a foreign Host header, and unknown routes answer 404', async () => {
    const { app } = await start();

    const page = await request(app.port, { path: '/debug', host: `localhost:${app.port}` });
    assert.equal(page.status, 200);
    assert.match(page.body, /<script>/);
    assert.doesNotMatch(page.body, /(src|href)="https?:/);
    for (const route of ['/debug', '/debug/state']) {
      assert.equal((await request(app.port, { path: route, host: `evil.example:${app.port}` })).status, 403);
    }
    assert.equal((await request(app.port, { path: '/nope' })).status, 404);
    assert.equal((await request(app.port, { path: '/' })).status, 404);
    assert.equal((await request(app.port, { method: 'POST', path: '/debug' })).status, 404);
  });

  test('is bound to 127.0.0.1 only', async (t) => {
    const { app } = await start();
    const external = Object.values(os.networkInterfaces())
      .flat()
      .find((address) => address?.family === 'IPv4' && !address.internal);
    if (external === undefined) return t.skip('this machine has no non-loopback IPv4 address');

    const outcome = await new Promise<string>((resolve) => {
      const socket = net.connect({ host: external.address, port: app.port });
      socket.on('connect', () => {
        socket.destroy();
        resolve('connected');
      });
      socket.on('error', (error: NodeJS.ErrnoException) => resolve(error.code ?? 'error'));
    });
    assert.equal(outcome, 'ECONNREFUSED');
  });

  test('replaying the synthetic recording ends the match and records a scrubbed copy', async () => {
    const { app, token, lines } = await start({ record: true });
    const recordingPath = /^Recording game state posts to (.+)$/.exec(lines.at(-1) ?? '')?.[1];
    assert.ok(recordingPath, `no recording line in ${lines.join('\n')}`);

    const { posts } = await replayRecording({ file: FIXTURE, port: app.port, token, speed: 1000 });

    assert.ok(['post-game', 'no-game'].includes((await debugState(app.port)).phase));
    assert.ok(lines.includes('Phase is now post game.'));
    const recorded = fs.readFileSync(recordingPath, 'utf8').trim().split('\n');
    assert.equal(recorded.length, posts);
    for (const line of recorded) {
      const { post: body } = JSON.parse(line) as { post: { auth?: unknown; player?: Record<string, unknown> } };
      assert.equal(body.auth, undefined);
      for (const field of ['steamid', 'accountid', 'name']) assert.equal(body.player?.[field], undefined);
    }
  });
});

type EventStream = { status: number; contentType: string | undefined; next(): Promise<PageState>; close(): void };

function openEvents(port: number, cookie: string | undefined): Promise<EventStream> {
  return new Promise((resolve, reject) => {
    const headers = cookie === undefined ? {} : { cookie };
    const req = http.get({ host: '127.0.0.1', port, path: '/events', headers }, (res) => {
      const ready: PageState[] = [];
      const waiting: ((state: PageState) => void)[] = [];
      let buffer = '';
      res.setEncoding('utf8');
      res.on('data', (chunk: string) => {
        buffer += chunk;
        for (let end = buffer.indexOf('\n\n'); end !== -1; end = buffer.indexOf('\n\n')) {
          const data = buffer
            .slice(0, end)
            .split('\n')
            .filter((line) => line.startsWith('data: '))
            .map((line) => line.slice('data: '.length))
            .join('\n');
          buffer = buffer.slice(end + 2);
          if (data === '') continue;
          const state = JSON.parse(data) as PageState;
          const waiter = waiting.shift();
          if (waiter === undefined) ready.push(state);
          else waiter(state);
        }
      });
      resolve({
        status: res.statusCode ?? 0,
        contentType: res.headers['content-type'],
        next: () => {
          const state = ready.shift();
          return state === undefined ? new Promise((resolveNext) => waiting.push(resolveNext)) : Promise.resolve(state);
        },
        close: () => req.destroy(),
      });
    });
    req.on('error', reject);
  });
}

async function cookieFor(uiPort: number, key: string): Promise<string> {
  const reply = await request(uiPort, { path: `/?key=${key}` });
  assert.equal(reply.status, 303);
  const setCookie = reply.headers['set-cookie']?.[0] ?? '';
  return setCookie.split(';')[0];
}

describe('phone page', () => {
  test('no key or a wrong key answers 401, the right key answers 303 with an HttpOnly cookie', async () => {
    const { app, uiKey } = await start();
    const wrongKey = `${uiKey.slice(1)}0`;

    const noKey = await request(app.uiPort, { path: '/' });
    assert.equal(noKey.status, 401);
    assert.match(noKey.body, /scan the QR code shown in the dota2-helper terminal/);
    assert.equal((await request(app.uiPort, { path: `/?key=${wrongKey}` })).status, 401);
    assert.equal((await request(app.uiPort, { path: '/?key=' })).status, 401);

    const redirect = await request(app.uiPort, { path: `/?key=${uiKey}` });
    assert.equal(redirect.status, 303);
    assert.equal(redirect.headers.location, '/');
    assert.deepEqual(redirect.headers['set-cookie'], [
      `dota2_helper_key=${uiKey}; HttpOnly; SameSite=Lax; Path=/; Max-Age=31536000`,
    ]);
  });

  test('the cookie answers 200 with the page and its CSP, and a wrong cookie answers 401', async () => {
    const { app, uiKey } = await start();
    const cookie = await cookieFor(app.uiPort, uiKey);

    const page = await request(app.uiPort, { path: '/', cookie });
    assert.equal(page.status, 200);
    assert.equal(
      page.headers['content-security-policy'],
      "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src data:",
    );
    assert.match(page.body, /<h1>dota2-helper<\/h1>/);
    assert.match(page.body, /Steam was not found\./);
    assert.doesNotMatch(page.body, /(src|href)="https?:/);
    assert.equal((await request(app.uiPort, { path: '/', cookie: `dota2_helper_key=${uiKey.slice(1)}0` })).status, 401);
    assert.equal((await request(app.uiPort, { path: '/debug', cookie })).status, 404);
  });

  test('/events needs the cookie, sends the current state at once, and sends each GSI post', async () => {
    const { app, uiKey, token } = await start();

    const refused = await openEvents(app.uiPort, undefined);
    refused.close();
    assert.equal(refused.status, 401);

    const events = await openEvents(app.uiPort, await cookieFor(app.uiPort, uiKey));
    cleanups.push(() => events.close());
    assert.equal(events.status, 200);
    assert.equal(events.contentType, 'text/event-stream');
    const first = await events.next();
    assert.equal(first.match.phase, 'no-game');
    assert.equal(typeof first.serverTime, 'number');

    assert.equal((await post(app.port, { ...inProgress, auth: { token } })).status, 200);
    const second = await events.next();
    assert.equal(second.match.phase, 'in-progress');
    assert.equal(second.match.snapshot?.hero?.name, 'antimage');
  });

  test('is reachable on a non-loopback address', async (t) => {
    const { app } = await start();
    const external = Object.values(os.networkInterfaces())
      .flat()
      .find((address) => address?.family === 'IPv4' && !address.internal);
    if (external === undefined) return t.skip('this machine has no non-loopback IPv4 address');

    const status = await new Promise<number>((resolve, reject) => {
      http.get({ host: external.address, port: app.uiPort, path: '/' }, (res) => {
        res.resume();
        resolve(res.statusCode ?? 0);
      }).on('error', reject);
    });
    assert.equal(status, 401);
  });

  test('logs the phone URL for the best LAN address, a QR code, and the other addresses', async () => {
    const interfaces = { 'vEthernet (WSL)': [ipv4('172.20.112.1')], 'Wi-Fi': [ipv4('192.168.1.20')] };
    const { app, uiKey, lines } = await start({ interfaces });

    const urlLine = lines.indexOf(`Open on your phone (same Wi-Fi): http://192.168.1.20:${app.uiPort}/?key=${uiKey}`);
    assert.ok(urlLine > lines.indexOf(`Debug page: http://127.0.0.1:${app.port}/debug`), lines.join('\n'));
    assert.ok(lines[urlLine + 1].split('\n').length >= 10, 'a QR block of several lines follows the URL');
    assert.equal(lines[urlLine + 2], 'Other addresses: 172.20.112.1');
    assert.ok(!lines.includes('No network address found, so only this PC can open the app.'));
  });

  test('logs no other addresses with one LAN address, and the no-address line with none', async () => {
    const one = await start({ interfaces: { 'Wi-Fi': [ipv4('192.168.1.20')] } });
    const none = await start();

    assert.ok(one.lines.some((line) => line.startsWith('Open on your phone')));
    assert.ok(!one.lines.some((line) => line.startsWith('Other addresses')));
    assert.ok(none.lines.includes('No network address found, so only this PC can open the app.'));
    assert.ok(!none.lines.some((line) => line.startsWith('Open on your phone')));
  });

  test('opens the 127.0.0.1 URL in the browser once when asked, and never otherwise', async () => {
    const opening = await start({ openBrowser: true });
    const quiet = await start({ openBrowser: false });

    assert.deepEqual(opening.opened, [`http://127.0.0.1:${opening.app.uiPort}/?key=${opening.uiKey}`]);
    assert.ok(opening.lines.includes('Opened the app in your browser.'));
    assert.deepEqual(quiet.opened, []);
    assert.ok(!quiet.lines.includes('Opened the app in your browser.'));
  });

  test('a phone cookie from one run still opens the page after a restart', async () => {
    const home = tempHome();
    const first = await start({ home });
    const cookie = await cookieFor(first.app.uiPort, first.uiKey);

    const second = await start({ home });

    assert.equal(second.uiKey, first.uiKey);
    assert.equal((await request(second.app.uiPort, { path: '/', cookie })).status, 200);
  });
});
