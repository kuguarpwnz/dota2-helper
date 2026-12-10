import type { Position } from '../match-setup/match-setup.ts';
import type { ProviderContext, ProviderResult, StatsProvider } from './provider.ts';
import type { StatsSlice } from './slice.ts';

export type StatsStore = {
  // A provider loads again when your position changes, so every hero keeps one set of slices per provider, for the position you play now.
  request(heroId: number, position: Position | undefined): Promise<void>;
  slices(heroId: number): StatsSlice[];
  loaded(): StatsSlice[];
  // Every hero loads again on its next request. Providers answer from their saved copy until it is older than the refresh interval.
  recheck(): void;
};

type Entry = { state: 'loading' | 'loaded' | 'due' | 'failed'; position: Position | undefined; slices: StatsSlice[] };
type Tracked = { provider: StatsProvider; heroes: Map<number, Entry> };

export function createStatsStore(options: {
  providers: StatsProvider[];
  patch: string;
  context: Omit<ProviderContext, 'now'>;
  heroName: (heroId: number) => string;
  log: (line: string) => void;
}): StatsStore {
  const { patch, context, heroName, log } = options;
  const tracked: Tracked[] = options.providers.map((provider) => ({ provider, heroes: new Map() }));

  async function load({ provider, heroes }: Tracked, heroId: number, position: Position | undefined): Promise<void> {
    const previous = heroes.get(heroId)?.slices ?? [];
    heroes.set(heroId, { state: 'loading', position, slices: previous });
    const result = await provider
      .load({ heroId, patch, position }, { ...context, now: Date.now() })
      .catch((error: unknown): ProviderResult => ({ error: error instanceof Error ? error.message : String(error) }));
    const from = `${heroName(heroId)} from ${provider.name}`;
    if ('error' in result) {
      heroes.set(heroId, { state: 'failed', position, slices: previous });
      log(`Could not load item stats for ${from}: ${result.error}`);
      return;
    }
    heroes.set(heroId, { state: 'loaded', position, slices: result.slices });
    if (result.refreshError !== undefined) {
      log(`Could not refresh item stats for ${from}, so the app uses the saved ones: ${result.refreshError}`);
    } else if (result.fetched) log(`Loaded item stats for ${from} (patch ${patch}).`);
  }

  return {
    async request(heroId, position) {
      const isDue = (entry: Entry | undefined) =>
        entry === undefined || entry.state === 'due' || (entry.state !== 'loading' && entry.position !== position);
      const due = tracked.filter(({ heroes }) => isDue(heroes.get(heroId)));
      await Promise.all(due.map((entry) => load(entry, heroId, position)));
    },
    slices(heroId) {
      return tracked.flatMap(({ heroes }) => heroes.get(heroId)?.slices ?? []);
    },
    loaded() {
      return tracked.flatMap(({ heroes }) => [...heroes.values()].flatMap((entry) => entry.slices));
    },
    recheck() {
      for (const { heroes } of tracked) {
        for (const [heroId, entry] of heroes) if (entry.state !== 'loading') heroes.set(heroId, { ...entry, state: 'due' });
      }
    },
  };
}
