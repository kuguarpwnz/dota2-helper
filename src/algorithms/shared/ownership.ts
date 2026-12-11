import type { Item } from '../../data/items.ts';

// Every item name "owned," by holding it directly or by holding it built into a bigger item.
export function within(names: Iterable<string>, byName: Map<string, Item>): Set<string> {
  const found = new Set<string>();
  const visit = (name: string) => {
    if (found.has(name)) return;
    found.add(name);
    for (const component of byName.get(name)?.components ?? []) visit(component);
  };
  for (const name of names) visit(name);
  return found;
}
