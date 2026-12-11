import type { Position } from '../../match-setup/match-setup.ts';
import type { ThreatTag } from './hero-threats.ts';

// Standard Dota itemization for each threat, independent of any one hero or patch:
// true strike against evasion, detection against invisibility, AOE against illusions,
// Black King Bar against most magical threats, armor and reflection against physical
// burst, dispel/block against disables and silences, and burn against healing.
export const COUNTER_ITEMS: Record<ThreatTag, string[]> = {
  evasion: ['monkey_king_bar', 'bloodthorn', 'mjollnir'],
  invisibility: ['ward_sentry', 'gem', 'dust'],
  illusions: ['bfury', 'mjollnir', 'maelstrom', 'radiance'],
  magic_burst: ['black_king_bar', 'pipe', 'glimmer_cape', 'aeon_disk'],
  physical_burst: ['black_king_bar', 'assault', 'blade_mail', 'hurricane_pike'],
  disables: ['black_king_bar', 'lotus_orb'],
  silences: ['black_king_bar', 'lotus_orb'],
  healing: ['spirit_vessel', 'urn_of_shadows'],
  mana_burn: ['black_king_bar'],
};

// A position 1 threat counts more than a position 5 one; an unknown position counts as a middling one.
export function positionWeight(position: Position | null): number {
  return position === null ? 0.6 : (6 - position) / 5;
}
