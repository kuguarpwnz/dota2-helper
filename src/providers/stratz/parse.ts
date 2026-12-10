import type { Item } from '../../data/items.ts';
import { isJsonObject } from '../../gsi/snapshot.ts';

export type PurchaseKind = 'starting' | 'full' | 'boots';

// minute is the game minute of a full item's purchase, or the average minute of a boots purchase. Starting items have none.
export type ItemPurchase = { kind: PurchaseKind; item: string; minute: number | undefined; matches: number; wins: number };

const LISTS: { kind: PurchaseKind; key: string }[] = [
  { kind: 'starting', key: 'itemStartingPurchase' },
  { kind: 'full', key: 'itemFullPurchase' },
  { kind: 'boots', key: 'itemBootPurchase' },
];

const toCount = (value: unknown) => (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined);

const averageMinute = (seconds: unknown) =>
  typeof seconds === 'number' && Number.isFinite(seconds) && seconds >= 0 ? Math.floor(seconds / 60) : undefined;

function readRow(row: unknown, kind: PurchaseKind) {
  if (!isJsonObject(row)) return undefined;
  const itemId = toCount(row.itemId);
  const instance = toCount(row.instance);
  const matches = toCount(row.matchCount);
  const wins = toCount(row.winCount);
  const minute = kind === 'full' ? toCount(row.time) : kind === 'boots' ? averageMinute(row.timeAverage) : undefined;
  const wasGiven = row.wasGiven ?? false;
  if (itemId === undefined || instance === undefined || matches === undefined || wins === undefined || wins > matches) return undefined;
  if ((kind === 'full' && minute === undefined) || typeof wasGiven !== 'boolean') return undefined;
  return { itemId, instance, matches, wins, minute, wasGiven };
}

export function parseItemPurchases(raw: unknown, items: Item[]): { purchases: ItemPurchase[] } | { error: string } {
  const heroStats = isJsonObject(raw) && isJsonObject(raw.data) ? raw.data.heroStats : undefined;
  if (!isJsonObject(heroStats)) return { error: 'data.heroStats is missing or not an object' };
  const nameById = new Map(items.map((item) => [item.id, item.name]));
  const purchases: ItemPurchase[] = [];
  for (const { kind, key } of LISTS) {
    const rows = heroStats[key];
    if (!Array.isArray(rows)) return { error: `${key} is not a list` };
    for (const [index, value] of rows.entries()) {
      const row = readRow(value, kind);
      if (row === undefined) {
        return { error: `${key} row ${index} is not { itemId, instance, matchCount, winCount${kind === 'full' ? ', time' : ''} }` };
      }
      // STRATZ repeats an item per extra copy and per copy a teammate gave. Keeping only the first copy the player bought keeps every count a count of matches.
      if (row.instance !== 0 || row.wasGiven) continue;
      const item = nameById.get(row.itemId);
      if (item !== undefined) purchases.push({ kind, item, minute: row.minute, matches: row.matches, wins: row.wins });
    }
  }
  return { purchases };
}
