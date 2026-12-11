import crypto from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import QRCode from 'qrcode';
import packageJson from '../package.json' with { type: 'json' };
import { suggestBuild } from './algorithms/build-order.ts';
import { suggestCounters } from './algorithms/stats-and-counters.ts';
import { loadHeroes } from './data/heroes.ts';
import { loadItems } from './data/items.ts';
import { loadPatch } from './data/patch.ts';
import { checkStratzToken, readStratzToken, REJECTED_TOKEN, removeStratzToken, saveStratzToken, type StratzStatus } from './data/stratz.ts';
import { DEBUG_PAGE, DEBUG_PAGE_CSP } from './debug-page.ts';
import { advanceMatch, INITIAL_MATCH, type MatchEvent } from './gsi/match.ts';
import { createRecorder } from './gsi/recorder.ts';
import { GsiParseError, isJsonObject, parseGsiPost, type GsiSnapshot } from './gsi/snapshot.ts';
import { applySetupAction, EMPTY_SETUP, parseMatchSetup, setupForMatch, type MatchSetup } from './match-setup/match-setup.ts';
import { currentOnboarding, NO_PROGRESS, parseProgress, skipStep, type OnboardingAction, type Progress } from './onboarding/onboarding.ts';
import { PROVIDERS } from './providers/registry.ts';
import { readBody } from './read-body.ts';
import { appDataDir, ensureSecret } from './setup/app-data.ts';
import type { Host } from './setup/host.ts';
import { GSI_RATE_ENV, parseGsiRate } from './setup/gsi-config.ts';
import { describeSetup, runSetup, setupLogLines } from './setup/setup.ts';
import { filterByDataSource, type StatsSlice } from './stats/slice.ts';
import { hoursToMs, parseStatsRefreshHours, STATS_REFRESH_ENV } from './stats/refresh.ts';
import { createStatsStore } from './stats/store.ts';
import { lanAddresses } from './ui/lan.ts';
import { renderPage } from './ui/page.ts';
import { startUiServer } from './ui/server.ts';

export type App = { port: number; uiPort: number; statsSlices(heroId: number): StatsSlice[]; close(): Promise<void> };

const LISTEN_HOST = '127.0.0.1';
const MAX_BODY_BYTES = 1024 * 1024;
const SETUP_FILE = 'match-setup.json';
const PROGRESS_FILE = 'onboarding.json';

const describeEvent = (event: MatchEvent) =>
  event.kind === 'match-started' ? `Match ${event.matchId} started.` : `Phase is now ${event.to.replaceAll('-', ' ')}.`;

export async function startApp(options: {
  host: Host;
  port: number;
  uiPort: number;
  recordTo: string | undefined;
  openBrowser: boolean;
  log: (line: string) => void;
}): Promise<App> {
  const { host, log } = options;
  log(`dota2-helper ${packageJson.version} started on ${host.platform}, Node ${process.version}`);
  const gsiRate = parseGsiRate(host.env[GSI_RATE_ENV]);
  if (gsiRate.warning !== undefined) log(gsiRate.warning);
  const statsRefresh = parseStatsRefreshHours(host.env[STATS_REFRESH_ENV]);
  if (statsRefresh.warning !== undefined) log(statsRefresh.warning);
  let setup = runSetup(host, gsiRate.seconds);
  const logSetup = () => {
    for (const line of setupLogLines(describeSetup(setup))) log(line);
  };
  logSetup();
  const dataDir = appDataDir(host);
  const token = Buffer.from(ensureSecret(dataDir, 'gsi-token'));
  const uiKey = ensureSecret(dataDir, 'ui-key');

  const listSource = { dir: dataDir, fetchJson: host.fetchJson, now: Date.now(), log };
  const patch = await loadPatch(listSource);
  const [heroes, items] = await Promise.all([loadHeroes({ ...listSource, patch }), loadItems({ ...listSource, patch })]);
  const heroIds = new Set(heroes.map((hero) => hero.id));
  const heroNames = new Map(heroes.map((hero) => [hero.id, hero.displayName]));
  const heroName = (heroId: number) => heroNames.get(heroId) ?? `hero ${heroId}`;
  const stats =
    patch === undefined
      ? undefined
      : createStatsStore({
          providers: PROVIDERS,
          patch,
          context: { dir: dataDir, items, fetchJson: host.fetchJson, postJson: host.postJson, refreshAfterMs: hoursToMs(statsRefresh.hours) },
          heroName,
          log,
        });
  const setupPath = path.join(dataDir, SETUP_FILE);
  let matchSetup = readMatchSetup(setupPath);
  let match = INITIAL_MATCH;
  let stratz: StratzStatus = { saved: readStratzToken(dataDir) !== undefined, check: undefined, checkedAt: undefined };
  let pageHtml = '';
  // Items seen in your slots this match, so selling an early item does not bring it back as a suggestion.
  let seen = { matchId: undefined as string | undefined, items: new Set<string>() };

  const progressPath = path.join(dataDir, PROGRESS_FILE);
  let progress = readProgress(progressPath);
  const saveProgress = () => fs.writeFileSync(progressPath, JSON.stringify(progress));

  const heldItems = (snapshot: GsiSnapshot | undefined) => {
    const slots = snapshot?.items;
    const names = slots === undefined ? [] : [...slots.inventory, ...slots.backpack, ...slots.stash];
    return names.filter((name): name is string => name !== null);
  };
  const suggestionInput = () => {
    const snapshot = match.snapshot;
    const heroId = snapshot?.hero?.id;
    if (heroId === undefined || stats === undefined) return undefined;
    const consumed = [snapshot?.hero?.hasScepter === true ? 'ultimate_scepter' : [], snapshot?.hero?.hasShard === true ? 'aghanims_shard' : []].flat();
    return {
      slices: filterByDataSource(stats.slices(heroId), matchSetup.dataSource),
      position: matchSetup.myPosition ?? undefined,
      items,
      held: heldItems(snapshot),
      seen: [...seen.items, ...consumed],
      gold: snapshot?.gold,
    };
  };
  const currentBuild = () => {
    const suggestion = suggestionInput();
    return suggestion === undefined ? undefined : suggestBuild({ ...suggestion, shown: matchSetup.buildCount });
  };
  const currentCounters = () => {
    const suggestion = suggestionInput();
    return suggestion === undefined ? undefined : suggestCounters({ ...suggestion, enemies: matchSetup.enemies, shown: matchSetup.counterCount });
  };

  const requestStats = () => {
    const heroId = match.snapshot?.hero?.id;
    if (heroId !== undefined && heroIds.has(heroId)) void stats?.request(heroId, matchSetup.myPosition ?? undefined).then(() => ui.publish());
  };
  const changeMatchSetup = (next: MatchSetup) => {
    if (next === matchSetup) return;
    matchSetup = next;
    fs.writeFileSync(setupPath, JSON.stringify(matchSetup));
    requestStats();
  };

  const ui = await startUiServer({
    port: options.uiPort,
    key: uiKey,
    page: () => pageHtml,
    heroes,
    items,
    current: () => ({
      match,
      setup: matchSetup,
      stratz,
      build: currentBuild(),
      counters: currentCounters(),
      onboarding: currentOnboarding({ setup, progress, stratzSaved: stratz.saved, phoneReachable: phoneUrl !== undefined }),
    }),
    changeSetup: (action) => {
      const result = applySetupAction(matchSetup, action, { heroIds, myHeroId: match.snapshot?.hero?.id });
      if ('setup' in result) changeMatchSetup(result.setup);
      return result;
    },
    setStratzToken: async (next) => {
      if (next === undefined) {
        removeStratzToken(dataDir);
        stratz = { saved: false, check: undefined, checkedAt: undefined };
        stats?.recheck();
        requestStats();
        return { stratz };
      }
      const check = await checkStratzToken(host.postJson, next);
      if (check === 'rejected') return { error: REJECTED_TOKEN };
      saveStratzToken(dataDir, next);
      stratz = { saved: true, check, checkedAt: Date.now() };
      stats?.recheck();
      requestStats();
      return { stratz };
    },
    onboardingAction: (action: OnboardingAction) => {
      if (action.kind === 'recheck') {
        setup = runSetup(host, gsiRate.seconds);
        logSetup();
      } else {
        progress = skipStep(progress, action.step);
        saveProgress();
      }
    },
    onRemotePageOpen: () => {
      if (progress.phoneConnected) return false;
      progress = { ...progress, phoneConnected: true };
      saveProgress();
      return true;
    },
  });
  let recorder: ReturnType<typeof createRecorder> | undefined;
  let port = 0;

  async function handlePost(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const body = await readBody(req, MAX_BODY_BYTES);
    if (body === undefined) return send(res, 413);
    let raw: unknown;
    try {
      raw = JSON.parse(body.toString('utf8'));
    } catch {
      return send(res, 400);
    }
    if (!hasToken(raw, token)) return send(res, 401);
    let snapshot: GsiSnapshot;
    try {
      snapshot = parseGsiPost(raw);
    } catch (error) {
      if (error instanceof GsiParseError) return send(res, 400);
      throw error;
    }
    recorder?.record(raw);
    if (!progress.dotaConnected) {
      progress = { ...progress, dotaConnected: true };
      saveProgress();
    }
    const next = advanceMatch(match, snapshot, Date.now());
    match = next.state;
    if (seen.matchId !== match.matchId) seen = { matchId: match.matchId, items: new Set() };
    for (const name of heldItems(match.snapshot)) seen.items.add(name);
    for (const event of next.events) {
      log(describeEvent(event));
      if (event.kind === 'match-started') {
        changeMatchSetup(setupForMatch(matchSetup, event.matchId));
        stats?.recheck();
      }
    }
    requestStats();
    ui.publish();
    send(res, 200);
  }

  function handleGet(pathname: string, req: http.IncomingMessage, res: http.ServerResponse): void {
    if (req.headers.host !== `${LISTEN_HOST}:${port}` && req.headers.host !== `localhost:${port}`) return send(res, 403);
    if (pathname === '/debug') {
      return send(res, 200, DEBUG_PAGE, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': DEBUG_PAGE_CSP });
    }
    const statsSlices = (stats?.loaded() ?? []).map((slice) => ({
      label: slice.label,
      hero: heroName(slice.heroId),
      position: slice.position,
      patch: slice.patch,
      rows: slice.rows.length,
      fetchedAt: slice.fetchedAt,
    }));
    send(res, 200, JSON.stringify({ ...match, statsSlices }), { 'content-type': 'application/json' });
  }

  const server = http.createServer((req, res) => {
    const { pathname } = new URL(req.url ?? '/', `http://${LISTEN_HOST}`);
    if (req.method === 'POST' && pathname === '/') {
      handlePost(req, res).catch((error: unknown) => {
        log(`Could not handle a game state post: ${error instanceof Error ? error.message : String(error)}`);
        send(res, 500);
      });
    } else if (req.method === 'GET' && (pathname === '/debug' || pathname === '/debug/state')) {
      handleGet(pathname, req, res);
    } else {
      send(res, 404);
    }
  });

  server.listen(options.port, LISTEN_HOST);
  try {
    await once(server, 'listening');
  } catch (error) {
    await ui.close();
    throw error;
  }
  port = (server.address() as AddressInfo).port;
  log(`Debug page: http://${LISTEN_HOST}:${port}/debug`);

  const [phoneAddress, ...otherAddresses] = lanAddresses(host.networkInterfaces());
  const phoneUrl = phoneAddress === undefined ? undefined : `http://${phoneAddress}:${ui.port}/?key=${uiKey}`;
  if (phoneUrl === undefined) {
    log('No network address found, so only this PC can open the app.');
  } else {
    log(`Open on your phone (same Wi-Fi): ${phoneUrl}`);
    log((await QRCode.toString(phoneUrl, { type: 'terminal', small: true })).trimEnd());
    if (otherAddresses.length > 0) log(`Other addresses: ${otherAddresses.join(', ')}`);
    if (host.platform === 'win32') {
      log('If your phone cannot open the page, allow Node.js through Windows Firewall for private networks.');
    }
  }
  const pageContent = {
    phone: phoneUrl === undefined ? undefined : { url: phoneUrl, qrSvg: await QRCode.toString(phoneUrl, { type: 'svg' }) },
  };
  pageHtml = renderPage(pageContent);
  if (options.openBrowser) {
    host.openUrl(`http://${LISTEN_HOST}:${ui.port}/?key=${uiKey}`);
    log('Opened the app in your browser.');
  }

  if (options.recordTo !== undefined) {
    recorder = createRecorder(options.recordTo);
    log(`Recording game state posts to ${recorder.path}`);
  }

  return {
    port,
    uiPort: ui.port,
    statsSlices: (heroId) => stats?.slices(heroId) ?? [],
    close: async () => {
      await Promise.all([
        ui.close(),
        new Promise<void>((resolve, reject) => {
          server.close((error) => (error ? reject(error) : resolve()));
          server.closeAllConnections();
        }),
      ]);
    },
  };
}

function readMatchSetup(setupPath: string): MatchSetup {
  try {
    return parseMatchSetup(JSON.parse(fs.readFileSync(setupPath, 'utf8')));
  } catch {
    return EMPTY_SETUP;
  }
}

function readProgress(progressPath: string): Progress {
  try {
    return parseProgress(JSON.parse(fs.readFileSync(progressPath, 'utf8')));
  } catch {
    return NO_PROGRESS;
  }
}

function hasToken(raw: unknown, token: Buffer): boolean {
  const auth = isJsonObject(raw) ? raw.auth : undefined;
  const given = isJsonObject(auth) ? auth.token : undefined;
  if (typeof given !== 'string') return false;
  const givenBytes = Buffer.from(given);
  return givenBytes.length === token.length && crypto.timingSafeEqual(givenBytes, token);
}

function send(res: http.ServerResponse, status: number, body = '', headers: http.OutgoingHttpHeaders = {}): void {
  if (res.headersSent) return;
  res.writeHead(status, headers).end(body);
}
