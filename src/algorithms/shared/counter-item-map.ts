import type { Position } from '../../match-setup/match-setup.ts';
import type { ThreatTag } from './hero-threats.ts';

// Standard Dota itemization for each threat, independent of any one hero or patch:
// true strike against evasion, detection against invisibility, AOE against illusions,
// Black King Bar against magical threats and disables/silences that are cast as spells,
// armor and reflection against physical burst, and burn against healing.
export const COUNTER_ITEMS: Record<ThreatTag, string[]> = {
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
  disables: ['black_king_bar', 'lotus_orb', 'sphere'],
  silences: ['black_king_bar', 'lotus_orb', 'sphere'],
  // Urn of Shadows itself only deals damage; only its upgrade, Spirit Vessel, reduces healing.
  healing: ['spirit_vessel'],
  mana_burn: ['black_king_bar'],
};

// A position 1 threat counts more than a position 5 one; an unknown position counts as a middling one.
export function positionWeight(position: Position | null): number {
  return position === null ? 0.6 : (6 - position) / 5;
}
