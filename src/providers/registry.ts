import type { StatsProvider } from '../stats/provider.ts';
import { opendota } from './opendota/provider.ts';
import { stratz } from './stratz/provider.ts';

export const PROVIDERS: StatsProvider[] = [opendota, stratz];
