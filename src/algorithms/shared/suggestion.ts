import type { GoldFields } from './gold.ts';

// The common output shape every algorithm's items share: an item, how strongly it's called
// for, when it's usually bought (if that applies), and whether it's a confident pick or a
// long shot. What "share" means is up to the algorithm, a purchase share for one, a summed
// threat score for another.
export type Step = { item: string; share: number; minute: number | undefined; confident: boolean };
export type Suggestion = Step & GoldFields;
