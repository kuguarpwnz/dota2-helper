import type { Position } from '../../match-setup/match-setup.ts';
import type { ThreatEntry, ThreatTag } from './hero-threats.ts';

// Standard Dota itemization for each threat, independent of any one hero or patch: true strike
// against evasion, detection against invisibility, AOE against illusions, resistance against
// magical threats, armor and reflection against physical burst, and burn against healing.
// disables/silences aren't here - see counterItemsFor below, they need per-hero properties.
export const COUNTER_ITEMS: Record<Exclude<ThreatTag, 'disables' | 'silences'>, string[]> = {
  // Mjollnir's Chain Lightning "pierces evasion", but only the proc's own bolt - the attack
  // that triggers it is still subject to the target's evasion like any other attack. It doesn't
  // make your hits land, only the occasional bonus damage when one already did. MKB and
  // Bloodthorn make the attack itself unmissable, which is what actually answers this threat.
  evasion: ['monkey_king_bar', 'bloodthorn'],
  invisibility: ['ward_sentry', 'gem', 'dust'],
  illusions: ['bfury', 'mjollnir', 'maelstrom', 'radiance'],
  magic_burst: ['black_king_bar', 'pipe', 'glimmer_cape', 'aeon_disk', 'blade_mail'],
  // Black King Bar gives magic resistance and spell immunity, not physical damage reduction -
  // it only helps against physical burst indirectly, by blocking the disables that set it up.
  // That's the disables tag's job; it doesn't belong here too.
  physical_burst: ['assault', 'blade_mail', 'hurricane_pike', 'aeon_disk'],
  // Urn of Shadows itself only deals damage; only its upgrade, Spirit Vessel, reduces healing.
  healing: ['spirit_vessel'],
  mana_burn: ['black_king_bar'],
};

// A disable/silence's own properties decide which of the three generic answers apply - see the
// comment on DisableEntry. A disable that both pierces BKB and isn't reflectable (Black Hole,
// Chronosphere, Berserker's Call, Global Silence) correctly resolves to no items at all: none of
// the three generic counters do anything against it.
export function counterItemsFor(entry: ThreatEntry): string[] {
  if (typeof entry === 'string') return COUNTER_ITEMS[entry];
  const items: string[] = [];
  if (entry.blockableByBkb) items.push('black_king_bar');
  if (entry.reflectable) items.push('lotus_orb', 'sphere');
  return items;
}

// A position 1 threat counts more than a position 5 one; an unknown position counts as a middling one.
export function positionWeight(position: Position | null): number {
  return position === null ? 0.6 : (6 - position) / 5;
}
