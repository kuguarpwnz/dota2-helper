import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { startApp, type App } from './app.ts';
import { HEROES_URL, type Hero } from './data/heroes.ts';
import { ITEMS_URL, type Item } from './data/items.ts';
import { PATCH_URL } from './data/patch.ts';
import POPULARITY from './data/fixtures/opendota/item-popularity-hero-1.json' with { type: 'json' };
import TIMINGS from './data/fixtures/opendota/item-timings-hero-1.json' with { type: 'json' };
import PATCHES from './data/fixtures/opendota/patch.json' with { type: 'json' };
import FIXTURE_ITEMS from './data/fixtures/opendota/items.json' with { type: 'json' };
import { REJECTED_TOKEN, type TokenCheck } from './data/stratz.ts';
import type { MatchState } from './gsi/match.ts';
import type { MatchSetup, SetupAction } from './match-setup/match-setup.ts';
import { popularityUrl, timingsUrl } from './providers/opendota/provider.ts';
import { ANTI_MAGE_CARRY } from './providers/stratz/fixture.ts';
import { ITEM_PURCHASES_QUERY } from './providers/stratz/provider.ts';
import { replayRecording } from './gsi/replay.ts';
import { appDataDir, ensureSecret } from './setup/app-data.ts';
import type { Host } from './setup/host.ts';
import type { PageState } from './ui/server.ts';

const FIXTURE = path.join(import.meta.dirname, 'gsi', 'fixtures', 'synthetic-bot-match.jsonl');
const cleanups: (() => unknown)[] = [];
const OPENDOTA_HEROES = {
  '1': { id: 1, name: 'npc_dota_hero_antimage', localized_name: 'Anti-Mage', aliases: ['am'] },
  '2': { id: 2, name: 'npc_dota_hero_axe', localized_name: 'Axe', aliases: [] },
  '3': { id: 3, name: 'npc_dota_hero_bane', localized_name: 'Bane', aliases: [] },
  '5': { id: 5, name: 'npc_dota_hero_crystal_maiden', localized_name: 'Crystal Maiden', aliases: ['cm'] },
};

const OPENDOTA_ITEMS = {
  power_treads: { id: 63, dname: 'Power Treads', cost: 1400 },
  recipe_bracer: { id: 72, dname: 'Recipe: Bracer', cost: 210 },
};
const OPENDOTA = new Map<string, unknown>([
  [HEROES_URL, OPENDOTA_HEROES],
  [ITEMS_URL, OPENDOTA_ITEMS],
]);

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
  options: {
    record?: boolean;
    openBrowser?: boolean;
    interfaces?: Interfaces;
    home?: string;
    fetchJson?: Host['fetchJson'];
    postJson?: Host['postJson'];
  } = {},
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
    fetchJson: options.fetchJson ?? ((url) => Promise.resolve(OPENDOTA.get(url))),
    postJson: options.postJson ?? (() => Promise.reject(new Error('offline'))),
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
  options: {
    method?: string;
    path?: string;
    address?: string;
    host?: string;
    body?: string;
    cookie?: string;
    headers?: http.OutgoingHttpHeaders;
  },
): Promise<Reply> {
  const address = options.address ?? '127.0.0.1';
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: address,
        port,
        method: options.method ?? 'GET',
        path: options.path ?? '/',
        headers: {
          host: options.host ?? `${address}:${port}`,
          ...(options.cookie === undefined ? {} : { cookie: options.cookie }),
          ...options.headers,
        },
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
  test('with no Steam, logs the startup line, the steam-not-found status and steps, and the debug URL', async () => {
    const { app, host, lines } = await start();

    assert.match(lines[0], /^dota2-helper \d+\.\d+\.\d+ started on darwin, Node v\d+/);
    assert.equal(lines[1], 'Steam: Not found');
    assert.equal(lines[2], `Searched: ${path.join(host.homeDir, 'Library', 'Application Support', 'Steam')}`);
    assert.deepEqual(lines.slice(3, 6), ['To do:', '  1. Install Steam and Dota 2.', '  2. Restart this app.']);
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
      "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src data: https://cdn.steamstatic.com",
    );
    assert.match(page.body, /<h1>Dota 2 Helper<\/h1>/);
    assert.match(page.body, /<section id="onboarding" hidden>/);
    assert.match(page.body, /<div id="onb-find-dota" hidden>/);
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
    assert.deepEqual(first.setup, { myPosition: null, enemies: [], dataSource: 'auto', algorithm: 'build-order', buildCount: 3, counterCount: 10 });
    assert.equal(typeof first.serverTime, 'number');
    assert.ok(first.onboarding);
    assert.equal(first.onboarding.step, 'find-dota');
    assert.deepEqual(first.onboarding.report.status[0], ['Steam', 'Not found']);
    assert.deepEqual(first.onboarding.report.steps, ['Install Steam and Dota 2.', 'Restart this app.']);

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

const ITEM_ICONS = 'https://cdn.steamstatic.com/apps/dota2/images/dota_react/items/';
const JSON_HEADERS = { 'content-type': 'application/json' };

function postSetup(uiPort: number, cookie: string | undefined, action: unknown, headers: http.OutgoingHttpHeaders = JSON_HEADERS) {
  return request(uiPort, { method: 'POST', path: '/setup', cookie, body: JSON.stringify(action), headers });
}

async function addEnemies(uiPort: number, cookie: string, actions: SetupAction[]): Promise<MatchSetup> {
  let setup: MatchSetup | undefined;
  for (const action of actions) {
    const reply = await postSetup(uiPort, cookie, action);
    assert.equal(reply.status, 200, reply.body);
    setup = (JSON.parse(reply.body) as { setup: MatchSetup }).setup;
  }
  assert.ok(setup);
  return setup;
}

const gsiPost = (matchId: string, token: string) => ({ ...inProgress, map: { ...inProgress.map, matchid: matchId }, auth: { token } });

describe('match setup', () => {
  test('POST /setup answers 401 without the cookie and changes nothing', async () => {
    const { app, uiKey } = await start();

    assert.equal((await postSetup(app.uiPort, undefined, { kind: 'add-enemy', heroId: 2 })).status, 401);
    const events = await openEvents(app.uiPort, await cookieFor(app.uiPort, uiKey));
    cleanups.push(() => events.close());
    assert.deepEqual((await events.next()).setup.enemies, []);
  });

  test('POST /setup answers 415 for a non-JSON content type and 403 for a foreign Origin', async () => {
    const { app, uiKey } = await start();
    const cookie = await cookieFor(app.uiPort, uiKey);
    const add = { kind: 'add-enemy', heroId: 2 };

    assert.equal((await postSetup(app.uiPort, cookie, add, { 'content-type': 'text/plain' })).status, 415);
    assert.equal((await postSetup(app.uiPort, cookie, add, {})).status, 415);
    const foreign = { ...JSON_HEADERS, origin: 'http://evil.example' };
    assert.equal((await postSetup(app.uiPort, cookie, add, foreign)).status, 403);
    assert.equal((await postSetup(app.uiPort, cookie, add, { ...JSON_HEADERS, origin: 'null' })).status, 403);
    const sameOrigin = { 'content-type': 'application/json; charset=utf-8', origin: `http://127.0.0.1:${app.uiPort}` };
    assert.equal((await postSetup(app.uiPort, cookie, add, sameOrigin)).status, 200);
  });

  test('POST /setup answers 400 with a message for an invalid action', async () => {
    const { app, uiKey } = await start();
    const cookie = await cookieFor(app.uiPort, uiKey);

    for (const action of [{ kind: 'add-enemy', heroId: '2' }, { kind: 'add-enemy', heroId: 99 }, { kind: 'remove-enemy', heroId: 2 }]) {
      const reply = await postSetup(app.uiPort, cookie, action);
      assert.equal(reply.status, 400, JSON.stringify(action));
      const { error } = JSON.parse(reply.body) as { error: unknown };
      assert.equal(typeof error, 'string');
      assert.notEqual(error, '');
    }
    const notJson = await request(app.uiPort, { method: 'POST', path: '/setup', cookie, body: '{', headers: JSON_HEADERS });
    assert.equal(notJson.status, 400);
  });

  test('a valid action answers 200 with the setup and reaches every open page', async () => {
    const { app, uiKey } = await start();
    const cookie = await cookieFor(app.uiPort, uiKey);
    const pages = [await openEvents(app.uiPort, cookie), await openEvents(app.uiPort, cookie)];
    cleanups.push(() => pages.forEach((page) => page.close()));
    for (const page of pages) await page.next();

    const setup = await addEnemies(app.uiPort, cookie, [
      { kind: 'add-enemy', heroId: 5 },
      { kind: 'set-enemy-position', heroId: 5, position: 4 },
    ]);

    assert.deepEqual(setup.enemies, [{ heroId: 5, position: 4 }]);
    for (const page of pages) {
      assert.deepEqual((await page.next()).setup.enemies, [{ heroId: 5, position: null }]);
      assert.deepEqual((await page.next()).setup.enemies, [{ heroId: 5, position: 4 }]);
    }
  });

  test('your own hero from GSI cannot be added as an enemy', async () => {
    const { app, uiKey, token } = await start();
    const cookie = await cookieFor(app.uiPort, uiKey);
    assert.equal((await post(app.port, gsiPost('A', token))).status, 200);

    assert.equal((await postSetup(app.uiPort, cookie, { kind: 'add-enemy', heroId: 1 })).status, 400);
  });

  test('/heroes.json needs the cookie and lists the heroes sorted with portraits', async () => {
    const { app, uiKey } = await start();

    assert.equal((await request(app.uiPort, { path: '/heroes.json' })).status, 401);
    const reply = await request(app.uiPort, { path: '/heroes.json', cookie: await cookieFor(app.uiPort, uiKey) });
    assert.equal(reply.status, 200);
    assert.equal(reply.headers['cache-control'], 'no-cache');
    const heroes = JSON.parse(reply.body) as Hero[];
    assert.deepEqual(heroes.map((hero) => hero.displayName), ['Anti-Mage', 'Axe', 'Bane', 'Crystal Maiden']);
    assert.match(heroes[0].image, /^https:\/\/cdn\.steamstatic\.com\/.+\/antimage\.png$/);
  });

  test('/items.json needs the cookie and lists the items with display names, costs, and icons', async () => {
    const { app, uiKey } = await start();

    assert.equal((await request(app.uiPort, { path: '/items.json' })).status, 401);
    const reply = await request(app.uiPort, { path: '/items.json', cookie: await cookieFor(app.uiPort, uiKey) });
    assert.equal(reply.status, 200);
    assert.deepEqual(JSON.parse(reply.body) as Item[], [
      { id: 63, name: 'power_treads', displayName: 'Power Treads', cost: 1400, image: `${ITEM_ICONS}power_treads.png`, components: [] },
      { id: 72, name: 'recipe_bracer', displayName: 'Recipe: Bracer', cost: 210, image: `${ITEM_ICONS}recipe.png`, components: [] },
    ]);
  });

  test('a GSI post with a new match ID clears the enemies and keeps your position', async () => {
    const { app, uiKey, token } = await start();
    const cookie = await cookieFor(app.uiPort, uiKey);
    assert.equal((await post(app.port, gsiPost('A', token))).status, 200);
    await addEnemies(app.uiPort, cookie, [
      { kind: 'set-my-position', position: 3 },
      { kind: 'add-enemy', heroId: 2 },
    ]);
    const events = await openEvents(app.uiPort, cookie);
    cleanups.push(() => events.close());
    await events.next();

    assert.equal((await post(app.port, gsiPost('A', token))).status, 200);
    assert.deepEqual((await events.next()).setup, {
      matchId: 'A',
      myPosition: 3,
      enemies: [{ heroId: 2, position: null }],
      dataSource: 'auto',
      algorithm: 'build-order',
      buildCount: 3,
      counterCount: 10,
    });
    assert.equal((await post(app.port, gsiPost('B', token))).status, 200);
    assert.deepEqual((await events.next()).setup, { matchId: 'B', myPosition: 3, enemies: [], dataSource: 'auto', algorithm: 'build-order', buildCount: 3, counterCount: 10 });
  });

  test('the setup survives a restart of the app', async () => {
    const home = tempHome();
    const first = await start({ home });
    const setup = await addEnemies(first.app.uiPort, await cookieFor(first.app.uiPort, first.uiKey), [
      { kind: 'set-my-position', position: 1 },
      { kind: 'add-enemy', heroId: 3 },
      { kind: 'set-enemy-position', heroId: 3, position: 5 },
    ]);

    const second = await start({ home });
    const events = await openEvents(second.app.uiPort, await cookieFor(second.app.uiPort, second.uiKey));
    cleanups.push(() => events.close());

    assert.deepEqual((await events.next()).setup, setup);
  });
});

const OLD_TOKEN = 'old-token-0123456789abcdef';
const NEW_TOKEN = 'new-token-0123456789abcdef';
const STRATZ_WORKS = { status: 200, json: { data: { __typename: 'Query' } } };
const STRATZ_REJECTS = { status: 403, json: { message: 'A bearer token is required for a request.' } };

function stratzAccepting(...tokens: string[]): Host['postJson'] {
  return (_url, _body, headers) =>
    Promise.resolve(tokens.some((token) => headers.authorization === `Bearer ${token}`) ? STRATZ_WORKS : STRATZ_REJECTS);
}

const stratzOffline: Host['postJson'] = () => Promise.reject(new Error('getaddrinfo ENOTFOUND api.stratz.com'));
const tokenFile = (host: Host) => path.join(appDataDir(host), 'stratz-token');
const savedToken = (host: Host) => (fs.existsSync(tokenFile(host)) ? fs.readFileSync(tokenFile(host), 'utf8') : undefined);

function postToken(uiPort: number, cookie: string, body: unknown, headers: http.OutgoingHttpHeaders = JSON_HEADERS) {
  return request(uiPort, { method: 'POST', path: '/stratz-token', cookie, body: JSON.stringify(body), headers });
}

function tokenReply(reply: Reply): { saved: boolean; check?: TokenCheck; checkedAt?: number } {
  assert.equal(reply.status, 200, reply.body);
  return (JSON.parse(reply.body) as { stratz: { saved: boolean; check?: TokenCheck; checkedAt?: number } }).stratz;
}

describe('STRATZ token', () => {
  test('a token STRATZ accepts is saved, reaches every open page, and reads as saved after a restart', async () => {
    const home = tempHome();
    const first = await start({ home, postJson: stratzAccepting(NEW_TOKEN) });
    const cookie = await cookieFor(first.app.uiPort, first.uiKey);
    const events = await openEvents(first.app.uiPort, cookie);
    cleanups.push(() => events.close());
    assert.deepEqual((await events.next()).stratz, { saved: false });

    const stratz = tokenReply(await postToken(first.app.uiPort, cookie, { token: `  ${NEW_TOKEN}\n` }));

    assert.equal(stratz.saved, true);
    assert.equal(stratz.check, 'works');
    assert.equal(typeof stratz.checkedAt, 'number');
    assert.deepEqual((await events.next()).stratz, stratz);
    assert.equal(savedToken(first.host), NEW_TOKEN);
    const second = await start({ home });
    const restarted = await openEvents(second.app.uiPort, await cookieFor(second.app.uiPort, second.uiKey));
    cleanups.push(() => restarted.close());
    assert.deepEqual((await restarted.next()).stratz, { saved: true });
  });

  test('a token STRATZ rejects gets a one-time message and changes neither the saved token nor the status', async () => {
    const { app, host, uiKey } = await start({ postJson: stratzAccepting(OLD_TOKEN) });
    const cookie = await cookieFor(app.uiPort, uiKey);
    const statusNow = async () => {
      const stream = await openEvents(app.uiPort, cookie);
      cleanups.push(() => stream.close());
      return (await stream.next()).stratz;
    };

    const firstTry = await postToken(app.uiPort, cookie, { token: NEW_TOKEN });
    assert.deepEqual([firstTry.status, JSON.parse(firstTry.body)], [422, { error: REJECTED_TOKEN }]);
    assert.equal(savedToken(host), undefined);
    assert.deepEqual(await statusNow(), { saved: false });

    tokenReply(await postToken(app.uiPort, cookie, { token: OLD_TOKEN }));
    const rejected = await postToken(app.uiPort, cookie, { token: NEW_TOKEN });

    assert.equal(rejected.status, 422);
    assert.equal(savedToken(host), OLD_TOKEN);
    const status = await statusNow();
    assert.deepEqual([status.saved, status.check], [true, 'works']);
  });

  test('a token checked while STRATZ is unreachable is saved and says so', async () => {
    const { app, host, uiKey } = await start({ postJson: stratzOffline });

    const stratz = tokenReply(await postToken(app.uiPort, await cookieFor(app.uiPort, uiKey), { token: NEW_TOKEN }));

    assert.deepEqual([stratz.saved, stratz.check], [true, 'unreachable']);
    assert.equal(savedToken(host), NEW_TOKEN);
  });

  test('DELETE /stratz-token removes the saved token and tells every open page', async () => {
    const { app, host, uiKey } = await start({ postJson: stratzAccepting(NEW_TOKEN) });
    const cookie = await cookieFor(app.uiPort, uiKey);
    tokenReply(await postToken(app.uiPort, cookie, { token: NEW_TOKEN }));
    const events = await openEvents(app.uiPort, cookie);
    cleanups.push(() => events.close());
    assert.equal((await events.next()).stratz.saved, true);

    const stratz = tokenReply(await request(app.uiPort, { method: 'DELETE', path: '/stratz-token', cookie }));

    assert.deepEqual(stratz, { saved: false });
    assert.deepEqual((await events.next()).stratz, { saved: false });
    assert.equal(savedToken(host), undefined);
  });

  test('a token of the wrong shape answers 400 without echoing it and never reaches STRATZ', async () => {
    let calls = 0;
    const { app, host, uiKey } = await start({ postJson: () => (calls++, Promise.resolve(STRATZ_WORKS)) });
    const cookie = await cookieFor(app.uiPort, uiKey);

    for (const token of ['short-token', 'has spaces-0123456789 abcdef', 'quote"token-0123456789abc', 'x'.repeat(4097), 1234567890123456]) {
      const reply = await postToken(app.uiPort, cookie, { token });
      assert.equal(reply.status, 400, String(token));
      assert.ok(!reply.body.includes(String(token)), reply.body);
      assert.match((JSON.parse(reply.body) as { error: string }).error, /STRATZ token/);
    }
    assert.equal((await postToken(app.uiPort, cookie, {})).status, 400);
    assert.equal(calls, 0);
    assert.equal(savedToken(host), undefined);
  });

  test('POST /stratz-token keeps the cookie, JSON, and Origin rules', async () => {
    const { app, host, uiKey } = await start({ postJson: stratzAccepting(NEW_TOKEN) });
    const cookie = await cookieFor(app.uiPort, uiKey);
    const body = JSON.stringify({ token: NEW_TOKEN });

    assert.equal((await request(app.uiPort, { method: 'POST', path: '/stratz-token', body, headers: JSON_HEADERS })).status, 401);
    assert.equal((await postToken(app.uiPort, cookie, { token: NEW_TOKEN }, { 'content-type': 'text/plain' })).status, 415);
    assert.equal((await postToken(app.uiPort, cookie, { token: NEW_TOKEN }, { ...JSON_HEADERS, origin: 'http://evil.example' })).status, 403);
    const foreignDelete = { method: 'DELETE', path: '/stratz-token', cookie, headers: { origin: 'http://evil.example' } };
    assert.equal((await request(app.uiPort, foreignDelete)).status, 403);
    assert.equal(savedToken(host), undefined);
  });

  test('the token never appears in the page, the page events, the replies, or the log', async () => {
    const { app, uiKey, lines } = await start({ postJson: stratzAccepting(NEW_TOKEN) });
    const cookie = await cookieFor(app.uiPort, uiKey);
    const events = await openEvents(app.uiPort, cookie);
    cleanups.push(() => events.close());
    await events.next();

    const reply = await postToken(app.uiPort, cookie, { token: NEW_TOKEN });
    const broadcast = await events.next();
    const page = await request(app.uiPort, { path: '/', cookie });

    assert.equal(broadcast.stratz.check, 'works');
    for (const text of [reply.body, JSON.stringify(broadcast), page.body, ...lines]) assert.ok(!text.includes(NEW_TOKEN), text);
  });

  test('the page has a settings button, and the STRATZ token section lives only in the settings window', async () => {
    const { app, uiKey } = await start();

    const page = await request(app.uiPort, { path: '/', cookie: await cookieFor(app.uiPort, uiKey) });
    const dialogAt = page.body.indexOf('<dialog id="settings"');

    assert.equal(page.status, 200);
    assert.match(page.body, /<button id="open-settings" type="button" aria-label="Settings"/);
    assert.ok(dialogAt > 0, 'the page has the settings window');
    const dialog = page.body.slice(dialogAt, page.body.indexOf('</dialog>', dialogAt));
    assert.match(dialog, /<button class="settings-link" type="button" data-section="stratz">STRATZ token<\/button>/);
    assert.match(dialog, /<section id="stratz" class="settings-section"/);
    assert.doesNotMatch(page.body.slice(0, dialogAt), /id="stratz"/);
  });

  test('a phone on the LAN gets the same page and can save and remove the token', async (t) => {
    const external = Object.values(os.networkInterfaces())
      .flat()
      .find((address) => address?.family === 'IPv4' && !address.internal);
    if (external === undefined) return t.skip('this machine has no non-loopback IPv4 address');
    const { app, host, uiKey } = await start({ postJson: stratzAccepting(NEW_TOKEN) });
    const cookie = await cookieFor(app.uiPort, uiKey);
    const fromLan = { address: external.address, cookie, headers: { origin: `http://${external.address}:${app.uiPort}` } };

    const phonePage = await request(app.uiPort, { ...fromLan, path: '/' });
    const pcPage = await request(app.uiPort, { path: '/', cookie });
    const change = await request(app.uiPort, {
      ...fromLan,
      method: 'POST',
      path: '/stratz-token',
      body: JSON.stringify({ token: NEW_TOKEN }),
      headers: { ...JSON_HEADERS, ...fromLan.headers },
    });
    const savedFromPhone = savedToken(host);
    const removal = await request(app.uiPort, { ...fromLan, method: 'DELETE', path: '/stratz-token' });

    assert.equal(phonePage.status, 200);
    assert.equal(phonePage.body, pcPage.body);
    assert.equal(tokenReply(change).check, 'works');
    assert.equal(savedFromPhone, NEW_TOKEN);
    assert.deepEqual(tokenReply(removal), { saved: false });
    assert.equal(savedToken(host), undefined);
  });
});

async function until(check: () => boolean): Promise<void> {
  for (let tries = 0; !check() && tries < 500; tries++) await new Promise((resolve) => setTimeout(resolve, 10));
}

describe('item stats', () => {
  test('a replayed snapshot with Anti-Mage downloads his OpenDota stats once, even with several posts in flight', async () => {
    const answers = new Map<string, unknown>([
      [PATCH_URL, PATCHES],
      [HEROES_URL, OPENDOTA_HEROES],
      [ITEMS_URL, FIXTURE_ITEMS],
      [popularityUrl(1), POPULARITY],
      [timingsUrl(1), TIMINGS],
    ]);
    const fetched: string[] = [];
    let release = () => {};
    const released = new Promise<void>((resolve) => (release = resolve));
    const { app, token, lines } = await start({
      fetchJson: async (url) => {
        fetched.push(url);
        if (url === popularityUrl(1) || url === timingsUrl(1)) await released;
        return answers.get(url);
      },
    });
    const snapshot = fs
      .readFileSync(FIXTURE, 'utf8')
      .split('\n')
      .map((line) => (line === '' ? undefined : (JSON.parse(line) as { post: { hero?: { id?: number } } }).post))
      .find((body) => body?.hero?.id === 1);
    assert.ok(snapshot, 'the synthetic recording has a post with hero id 1');
    const loadedLine = 'Loaded item stats for Anti-Mage from OpenDota (patch 7.42).';

    const replies = await Promise.all(Array.from({ length: 5 }, () => post(app.port, { ...snapshot, auth: { token } })));
    release();
    await until(() => lines.includes(loadedLine));
    assert.equal((await post(app.port, { ...snapshot, auth: { token } })).status, 200);

    assert.deepEqual(replies.map((reply) => reply.status), [200, 200, 200, 200, 200]);
    assert.equal(fetched.filter((url) => url === popularityUrl(1)).length, 1);
    assert.equal(fetched.filter((url) => url === timingsUrl(1)).length, 1);
    assert.equal(lines.filter((line) => line === loadedLine).length, 1);
    const slices = app.statsSlices(1);
    assert.deepEqual(slices.map((slice) => slice.id), ['opendota/item-timings', 'opendota/item-popularity']);
    const state = JSON.parse((await request(app.port, { path: '/debug/state' })).body) as { statsSlices: unknown };
    assert.deepEqual(state.statsSlices, [
      { label: 'OpenDota item timings', hero: 'Anti-Mage', patch: '7.42', rows: 5, fetchedAt: slices[0].fetchedAt },
      { label: 'OpenDota item popularity', hero: 'Anti-Mage', patch: '7.42', rows: 16, fetchedAt: slices[1].fetchedAt },
    ]);
  });

  test('a failed download logs one line and retries in the next match, not on every post', async () => {
    const fetched: string[] = [];
    const answers = new Map<string, unknown>([[PATCH_URL, PATCHES], ...OPENDOTA]);
    const { app, token, lines } = await start({ fetchJson: (url) => (fetched.push(url), Promise.resolve(answers.get(url))) });
    const failures = () => lines.filter((line) => line.startsWith('Could not load item stats for Anti-Mage from OpenDota: '));

    await post(app.port, gsiPost('A', token));
    await until(() => failures().length > 0);
    await post(app.port, gsiPost('A', token));
    assert.equal(fetched.filter((url) => url === popularityUrl(1)).length, 1);
    assert.equal(failures().length, 1);
    assert.match(failures()[0], /itemPopularity answered in an unexpected shape/);

    await post(app.port, gsiPost('B', token));
    assert.equal(fetched.filter((url) => url === popularityUrl(1)).length, 2);
    assert.deepEqual(app.statsSlices(1), []);
  });

  test('with a STRATZ token, Anti-Mage loads for every position, then again for the position you pick, and the token never reaches a log', async () => {
    const asked: unknown[] = [];
    const postJson: Host['postJson'] = (_url, body, headers) => {
      if (headers.authorization !== `Bearer ${NEW_TOKEN}`) return Promise.resolve(STRATZ_REJECTS);
      const { query, variables } = body as { query: string; variables?: { positionIds: unknown } };
      if (query !== ITEM_PURCHASES_QUERY) return Promise.resolve(STRATZ_WORKS);
      asked.push(variables?.positionIds);
      return Promise.resolve({ status: 200, json: ANTI_MAGE_CARRY });
    };
    const answers = new Map<string, unknown>([
      ...OPENDOTA,
      [PATCH_URL, PATCHES],
      [ITEMS_URL, FIXTURE_ITEMS],
      [popularityUrl(1), POPULARITY],
      [timingsUrl(1), TIMINGS],
    ]);
    const { app, uiKey, token, lines } = await start({ postJson, fetchJson: (url) => Promise.resolve(answers.get(url)) });
    const cookie = await cookieFor(app.uiPort, uiKey);
    const stratzSlice = () => app.statsSlices(1).find((slice) => slice.id === 'stratz/item-purchases');
    const loaded = () => lines.filter((line) => line === 'Loaded item stats for Anti-Mage from STRATZ (patch 7.42).').length;

    await post(app.port, gsiPost('A', token));
    await until(() => app.statsSlices(1).length > 0);
    assert.equal(app.statsSlices(1).length, 2, 'OpenDota loaded');
    assert.equal(stratzSlice(), undefined, 'no token yet, so no STRATZ slice');

    tokenReply(await postToken(app.uiPort, cookie, { token: NEW_TOKEN }));
    await until(() => loaded() === 1);
    assert.equal(stratzSlice()?.position, undefined);

    assert.equal((await postSetup(app.uiPort, cookie, { kind: 'set-my-position', position: 1 })).status, 200);
    await until(() => loaded() === 2);
    assert.equal(stratzSlice()?.position, 1);
    await post(app.port, gsiPost('A', token));

    assert.deepEqual(asked, [null, ['POSITION_1']]);
    assert.ok(stratzSlice()?.rows.some((row) => row.item === 'bfury' && row.window.from === 14 * 60));
    assert.ok(lines.every((line) => !line.includes(NEW_TOKEN)));
  });
});
