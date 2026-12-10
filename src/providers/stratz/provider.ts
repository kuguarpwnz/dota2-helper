import fs from 'node:fs';
import path from 'node:path';
import { readStratzToken, STRATZ_URL, stratzHeaders } from '../../data/stratz.ts';
import { isJsonObject } from '../../gsi/snapshot.ts';
import type { Position } from '../../match-setup/match-setup.ts';
import type { ProviderContext, ProviderResult, StatsProvider, StatsRequest } from '../../stats/provider.ts';
import type { StatsSlice } from '../../stats/slice.ts';
import { toSlices } from './adapter.ts';
import { parseItemPurchases } from './parse.ts';

const ROW = 'itemId instance matchCount winCount';

// Without week STRATZ answers for the latest week. Without positionIds or bracketBasicIds it counts every position or rank.
// By default it drops item-and-minute rows under about 250 matches, which hid two thirds of Anti-Mage's Moon Shards. matchLimit: 0 keeps them.
export const ITEM_PURCHASES_QUERY = `query ItemPurchases($heroId: Short!, $positionIds: [MatchPlayerPositionType]) {
  heroStats {
    itemStartingPurchase(heroId: $heroId, positionIds: $positionIds) { ${ROW} wasGiven }
    itemFullPurchase(heroId: $heroId, positionIds: $positionIds, matchLimit: 0) { ${ROW} time }
    itemBootPurchase(heroId: $heroId, positionIds: $positionIds) { ${ROW} }
  }
}`;

export const REJECTED_SAVED_TOKEN = 'STRATZ rejected the saved token. Paste a new one in the settings.';

type Saved = { fetchedAt: number; answer: unknown };

const queryBody = (heroId: number, position: Position | undefined) => ({
  query: ITEM_PURCHASES_QUERY,
  variables: { heroId, positionIds: position === undefined ? null : [`POSITION_${position}`] },
});

function toResult(context: ProviderContext, request: StatsRequest, saved: Saved): { slices: StatsSlice[]; fetchedAt: number } | { error: string } {
  const parsed = parseItemPurchases(saved.answer, context.items);
  if ('error' in parsed) return { error: `STRATZ answered in an unexpected shape: ${parsed.error}.` };
  const { heroId, patch, position } = request;
  const { fetchedAt } = saved;
  return { fetchedAt, slices: toSlices({ heroId, patch, position, fetchedAt, purchases: parsed.purchases }) };
}

function graphqlError(json: unknown): string | undefined {
  const first: unknown = isJsonObject(json) && Array.isArray(json.errors) ? json.errors[0] : undefined;
  if (first === undefined) return undefined;
  return isJsonObject(first) && typeof first.message === 'string' ? first.message : 'no message';
}

async function download(context: ProviderContext, token: string, request: StatsRequest): Promise<Saved | { error: string }> {
  let reply: Awaited<ReturnType<ProviderContext['postJson']>>;
  try {
    reply = await context.postJson(STRATZ_URL, queryBody(request.heroId, request.position), stratzHeaders(token));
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

async function load(request: StatsRequest, context: ProviderContext): Promise<ProviderResult> {
  const token = readStratzToken(context.dir);
  if (token === undefined) return { slices: [], fetched: false };
  const file = `${request.heroId}-${request.position === undefined ? 'any' : `position-${request.position}`}.json`;
  const cachePath = path.join(context.dir, 'item-stats', 'stratz', request.patch, file);
  const cached = readCache(cachePath);
  const fromCache = cached === undefined ? undefined : toResult(context, request, cached);
  const saved = fromCache !== undefined && 'slices' in fromCache ? fromCache : undefined;
  if (saved !== undefined && context.now - saved.fetchedAt < context.refreshAfterMs) return { slices: saved.slices, fetched: false };
  const failed = (error: string): ProviderResult =>
    saved === undefined ? { error } : { slices: saved.slices, fetched: false, refreshError: error };

  const downloaded = await download(context, token, request);
  if ('error' in downloaded) return failed(downloaded.error);
  const result = toResult(context, request, downloaded);
  if ('error' in result) return failed(result.error);
  fs.mkdirSync(path.dirname(cachePath), { recursive: true });
  fs.writeFileSync(cachePath, JSON.stringify(downloaded));
  return { slices: result.slices, fetched: true };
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
