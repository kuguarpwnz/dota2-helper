import type { ProviderContext, ProviderResult, StatsProvider } from './provider.ts';
import type { StatsSlice } from './slice.ts';

export type StatsStore = {
  request(heroId: number): Promise<void>;
  slices(heroId: number): StatsSlice[];
  loaded(): StatsSlice[];
  retryFailed(): void;
};

type Entry = { kind: 'loading' } | { kind: 'loaded'; slices: StatsSlice[] } | { kind: 'failed' };
type Tracked = { provider: StatsProvider; heroes: Map<number, Entry> };

const slicesOf = (entry: Entry | undefined) => (entry?.kind === 'loaded' ? entry.slices : []);

export function createStatsStore(options: {
  providers: StatsProvider[];
  patch: string;
  context: Omit<ProviderContext, 'now'>;
  heroName: (heroId: number) => string;
  log: (line: string) => void;
}): StatsStore {
  const { patch, context, heroName, log } = options;
  const tracked: Tracked[] = options.providers.map((provider) => ({ provider, heroes: new Map() }));

  async function load({ provider, heroes }: Tracked, heroId: number): Promise<void> {
    heroes.set(heroId, { kind: 'loading' });
    const result = await provider
      .load({ heroId, patch }, { ...context, now: Date.now() })
      .catch((error: unknown): ProviderResult => ({ error: error instanceof Error ? error.message : String(error) }));
    const from = `${heroName(heroId)} from ${provider.name}`;
    if ('error' in result) {
      heroes.set(heroId, { kind: 'failed' });
      log(`Could not load item stats for ${from}: ${result.error}`);
      return;
    }
    heroes.set(heroId, { kind: 'loaded', slices: result.slices });
    if (result.refreshError !== undefined) {
      log(`Could not refresh item stats for ${from}, so the app uses the saved ones: ${result.refreshError}`);
    } else if (result.fetched) log(`Loaded item stats for ${from} (patch ${patch}).`);
  }

  return {
    async request(heroId) {
      await Promise.all(tracked.filter(({ heroes }) => !heroes.has(heroId)).map((entry) => load(entry, heroId)));
    },
    slices(heroId) {
      return tracked.flatMap(({ heroes }) => slicesOf(heroes.get(heroId)));
    },
    loaded() {
      return tracked.flatMap(({ heroes }) => [...heroes.values()].flatMap(slicesOf));
    },
    retryFailed() {
      for (const { heroes } of tracked) for (const [heroId, entry] of heroes) if (entry.kind === 'failed') heroes.delete(heroId);
    },
  };
}
