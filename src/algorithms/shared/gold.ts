import type { Item } from '../../data/items.ts';

export type GoldFields = {
  cost: number | undefined;
  // Gold still needed for the item after the parts you hold. Parts used by an item above are not counted twice.
  goldNeeded: number | undefined;
  // How much gold you lack, counting only the gold left after buying the items above. Undefined without gold from the game.
  goldShort: number | undefined;
  buyNow: boolean | undefined;
  // The most expensive missing part you can afford with that gold, when the whole item is out of reach.
  affordablePart: string | undefined;
};

type Need = { gold: number; parts: { item: string; gold: number }[] };

// Gold still needed for an item, using up held copies of it or its parts. Each missing part is listed with its own gold.
function need(name: string, bag: Map<string, number>, byName: Map<string, Item>): Need {
  const held = bag.get(name) ?? 0;
  if (held > 0) {
    bag.set(name, held - 1);
    return { gold: 0, parts: [] };
  }
  const item = byName.get(name);
  const cost = item?.cost ?? 0;
  if (item === undefined || item.components.length === 0) return { gold: cost, parts: [{ item: name, gold: cost }] };
  const recipe = Math.max(0, cost - item.components.reduce((sum, component) => sum + (byName.get(component)?.cost ?? 0), 0));
  const children = item.components.map((component) => need(component, bag, byName));
  const gold = recipe + children.reduce((sum, child) => sum + child.gold, 0);
  return { gold, parts: [{ item: name, gold }, ...children.flatMap((child) => child.parts)] };
}

// Adds cost and gold state to an ordered list of steps, carrying the held-items bag and
// remaining gold forward from one step to the next: a later step reflects what the steps
// above it would already spend. The list's order is never changed here.
export function annotateGold<T extends { item: string }>(steps: T[], items: Item[], held: string[], gold: number | undefined): (T & GoldFields)[] {
  const byName = new Map(items.map((item) => [item.name, item]));
  const bag = new Map<string, number>();
  for (const name of held) bag.set(name, (bag.get(name) ?? 0) + 1);
  let left = gold;
  return steps.map((step) => {
    const { gold: goldNeeded, parts } = need(step.item, bag, byName);
    const cost = byName.get(step.item)?.cost;
    if (left === undefined) return { ...step, cost, goldNeeded, goldShort: undefined, buyNow: undefined, affordablePart: undefined };
    const available = left;
    const buyNow = goldNeeded <= available;
    const affordable = buyNow ? [] : parts.filter((part) => part.item !== step.item && part.gold > 0 && part.gold <= available);
    const best = affordable.toSorted((a, b) => b.gold - a.gold)[0];
    left = Math.max(0, available - goldNeeded);
    return { ...step, cost, goldNeeded, goldShort: Math.max(0, goldNeeded - available), buyNow, affordablePart: best?.item };
  });
}
