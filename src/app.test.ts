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
import { appDataDir, ensureToken } from './setup/gsi-config.ts';
import type { Host } from './setup/host.ts';

const FIXTURE = path.join(import.meta.dirname, 'gsi', 'fixtures', 'synthetic-bot-match.jsonl');
const cleanups: (() => unknown)[] = [];

after(async () => {
  for (const cleanup of cleanups.reverse()) await cleanup();
});

type Started = { app: App; host: Host; token: string; lines: string[] };

async function start(record = false): Promise<Started> {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'dota2-helper-app-test-'));
  cleanups.push(() => fs.rmSync(home, { recursive: true, force: true }));
  const host: Host = { platform: 'darwin', homeDir: home, env: {}, readWindowsSteamPath: () => undefined };
  const lines: string[] = [];
  const recordTo = record ? path.join(home, 'recordings') : undefined;
  const app = await startApp({ host, port: 0, recordTo, log: (line) => lines.push(line) });
  cleanups.push(() => app.close());
  return { app, host, token: ensureToken(appDataDir(host)), lines };
}

type Reply = { status: number; body: string };

function request(port: number, options: { method?: string; path?: string; host?: string; body?: string }): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        method: options.method ?? 'GET',
        path: options.path ?? '/',
        headers: { host: options.host ?? `127.0.0.1:${port}` },
      },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk: string) => (body += chunk));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body }));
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
    assert.equal(lines.at(-1), `Debug page: http://127.0.0.1:${app.port}/debug`);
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
    const { app, token, lines } = await start(true);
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
