import type { StatsProvider } from '../stats/provider.ts';
import { opendota } from './opendota/provider.ts';

export const PROVIDERS: StatsProvider[] = [opendota];
