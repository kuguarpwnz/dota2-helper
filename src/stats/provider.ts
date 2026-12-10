import type { Item } from '../data/items.ts';
import type { Position } from '../match-setup/match-setup.ts';
import type { Bracket, StatsSlice } from './slice.ts';

export type StatsRequest = { heroId: number; patch: string; position?: Position; bracket?: Bracket };

export type ProviderContext = {
  dir: string;
  items: Item[];
  fetchJson: (url: string) => Promise<unknown>;
  postJson: (url: string, body: unknown, headers: Record<string, string>) => Promise<{ status: number; json: unknown }>;
  now: number;
  refreshAfterMs: number;
};

export type ProviderResult = { slices: StatsSlice[]; fetched: boolean; refreshError?: string } | { error: string };

export type StatsProvider = {
  id: string;
  name: string;
  load(request: StatsRequest, context: ProviderContext): Promise<ProviderResult>;
};
