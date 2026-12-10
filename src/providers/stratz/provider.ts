import fs from 'node:fs';
import path from 'node:path';
import { readStratzToken, STRATZ_URL, stratzHeaders } from '../../data/stratz.ts';
import { isJsonObject } from '../../gsi/snapshot.ts';
import type { ProviderContext, ProviderResult, StatsProvider, StatsRequest } from '../../stats/provider.ts';
import type { Bracket } from '../../stats/slice.ts';
import { toSlices } from './adapter.ts';
import { parseItemPurchases, type ItemPurchase } from './parse.ts';

const ROW = 'itemId instance matchCount winCount';

// Without week STRATZ answers for the latest week. Without positionIds or bracketBasicIds it counts every position or rank.
// By default it drops item-and-minute rows under about 250 matches, which hid two thirds of Anti-Mage's Moon Shards. matchLimit: 0 keeps them.
export const ITEM_PURCHASES_QUERY = `query ItemPurchases($heroId: Short!, $positionIds: [MatchPlayerPositionType], $bracketBasicIds: [RankBracketBasicEnum]) {
  heroStats {
    itemStartingPurchase(heroId: $heroId, positionIds: $positionIds, bracketBasicIds: $bracketBasicIds) { ${ROW} wasGiven }
    itemFullPurchase(heroId: $heroId, positionIds: $positionIds, bracketBasicIds: $bracketBasicIds, matchLimit: 0) { ${ROW} time }
    itemBootPurchase(heroId: $heroId, positionIds: $positionIds, bracketBasicIds: $bracketBasicIds) { ${ROW} timeAverage }
  }
}`;

export const REJECTED_SAVED_TOKEN = 'STRATZ rejected the saved token. Paste a new one in the settings.';

// The app copies the builds of the best players. When a hero and position has too few Divine–Immortal games in the week,
// it adds the next rank group down until there are enough. Witch Doctor mid had 78 Divine–Immortal games and a noisy build,
// while 684 games from Divine to Legend gave the same build as all ranks.
export const RANK_STEPS: (Bracket[] | undefined)[] = [
  ['divine-immortal'],
  ['divine-immortal', 'legend-ancient'],
  ['divine-immortal', 'legend-ancient', 'crusader-archon'],
  undefined,
];
export const MIN_MATCHES = 300;

const BRACKET_IDS: Record<Bracket, string> = {
  'herald-guardian': 'HERALD_GUARDIAN',
  'crusader-archon': 'CRUSADER_ARCHON',
  'legend-ancient': 'LEGEND_ANCIENT',
  'divine-immortal': 'DIVINE_IMMORTAL',
};

type Saved = { fetchedAt: number; answer: unknown };
type Loaded = { purchases: ItemPurchase[]; fetchedAt: number; fetched: boolean; refreshError?: string };

const queryBody = ({ heroId, position }: StatsRequest, brackets: Bracket[] | undefined) => ({
  query: ITEM_PURCHASES_QUERY,
  variables: {
    heroId,
    positionIds: position === undefined ? null : [`POSITION_${position}`],
    bracketBasicIds: brackets === undefined ? null : brackets.map((bracket) => BRACKET_IDS[bracket]),
  },
});

function parse(context: ProviderContext, saved: Saved): { purchases: ItemPurchase[]; fetchedAt: number } | { error: string } {
  const parsed = parseItemPurchases(saved.answer, context.items);
  if ('error' in parsed) return { error: `STRATZ answered in an unexpected shape: ${parsed.error}.` };
  return { purchases: parsed.purchases, fetchedAt: saved.fetchedAt };
}

// The matches behind the most bought item, which is close to the number of games in the answer.
export function sampleSize(purchases: ItemPurchase[]): number {
  const totals = new Map<string, number>();
  for (const { kind, item, matches } of purchases) totals.set(`${kind} ${item}`, (totals.get(`${kind} ${item}`) ?? 0) + matches);
  return Math.max(0, ...totals.values());
}

function graphqlError(json: unknown): string | undefined {
  const first: unknown = isJsonObject(json) && Array.isArray(json.errors) ? json.errors[0] : undefined;
  if (first === undefined) return undefined;
  return isJsonObject(first) && typeof first.message === 'string' ? first.message : 'no message';
}

async function download(context: ProviderContext, token: string, body: unknown): Promise<Saved | { error: string }> {
  let reply: Awaited<ReturnType<ProviderContext['postJson']>>;
  try {
    reply = await context.postJson(STRATZ_URL, body, stratzHeaders(token));
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
  // Cloudflare also answers 403, with an HTML page, so only STRATZ's own JSON answer means the token is wrong.
  if ((reply.status === 401 || reply.status === 403) && isJsonObject(reply.json)) return { error: REJECTED_SAVED_TOKEN };
  if (reply.status !== 200) return { error: `STRATZ answered ${reply.status}.` };
  const error = graphqlError(reply.json);
  if (error !== undefined) return { error: `STRATZ answered with an error: ${error}` };
  return { fetchedAt: context.now, answer: reply.json };
}

async function loadAnswer(context: ProviderContext, token: string, request: StatsRequest, brackets: Bracket[] | undefined): Promise<Loaded | { error: string }> {
  const position = request.position === undefined ? 'any' : `position-${request.position}`;
  const file = `${request.heroId}-${position}-${brackets?.join('+') ?? 'all-ranks'}.json`;
  const cachePath = path.join(context.dir, 'item-stats', 'stratz', request.patch, file);
  const cached = readCache(cachePath);
  const fromCache = cached === undefined ? undefined : parse(context, cached);
  const saved = fromCache !== undefined && 'purchases' in fromCache ? fromCache : undefined;
  if (saved !== undefined && context.now - saved.fetchedAt < context.refreshAfterMs) return { ...saved, fetched: false };
  const failed = (error: string) => (saved === undefined ? { error } : { ...saved, fetched: false, refreshError: error });

  const downloaded = await download(context, token, queryBody(request, brackets));
  if ('error' in downloaded) return failed(downloaded.error);
  const parsed = parse(context, downloaded);
  if ('error' in parsed) return failed(parsed.error);
  fs.mkdirSync(path.dirname(cachePath), { recursive: true });
  fs.writeFileSync(cachePath, JSON.stringify(downloaded));
  return { ...parsed, fetched: true };
}

async function load(request: StatsRequest, context: ProviderContext): Promise<ProviderResult> {
  const token = readStratzToken(context.dir);
  if (token === undefined) return { slices: [], fetched: false };
  let fetched = false;
  for (const brackets of RANK_STEPS) {
    const loaded = await loadAnswer(context, token, request, brackets);
    if ('error' in loaded) return loaded;
    fetched ||= loaded.fetched;
    if (brackets !== undefined && sampleSize(loaded.purchases) < MIN_MATCHES) continue;
    const { heroId, patch, position } = request;
    const slices = toSlices({ heroId, patch, position, brackets, fetchedAt: loaded.fetchedAt, purchases: loaded.purchases });
    return { slices, fetched, ...(loaded.refreshError === undefined ? {} : { refreshError: loaded.refreshError }) };
  }
  throw new Error('RANK_STEPS must end with every rank.');
}

function readCache(cachePath: string): Saved | undefined {
  let cached: unknown;
  try {
    cached = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
  } catch {
    return undefined;
  }
  return isJsonObject(cached) && typeof cached.fetchedAt === 'number' ? { fetchedAt: cached.fetchedAt, answer: cached.answer } : undefined;
}

export const stratz: StatsProvider = { id: 'stratz', name: 'STRATZ', load };
