import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { HERO_THREATS, tagOf, type ThreatTag } from './hero-threats.ts';

const TAGS: ThreatTag[] = ['evasion', 'invisibility', 'illusions', 'magic_burst', 'physical_burst', 'disables', 'silences', 'healing', 'mana_burn'];
const has = (id: number, tag: ThreatTag) => HERO_THREATS[id]?.some((entry) => tagOf(entry) === tag) ?? false;

describe('HERO_THREATS', () => {
  test('covers most of the hero roster with only known tags', () => {
    const ids = Object.keys(HERO_THREATS).map(Number);
    assert.ok(ids.length > 100, `expected over 100 heroes, got ${ids.length}`);
    for (const [id, entries] of Object.entries(HERO_THREATS)) {
      assert.ok(Number.isInteger(Number(id)) && Number(id) > 0, `bad hero id ${id}`);
      const tags = entries.map(tagOf);
      for (const tag of tags) assert.ok(TAGS.includes(tag), `unknown tag ${tag} on hero ${id}`);
      assert.equal(new Set(tags).size, tags.length, `duplicate tag on hero ${id}`);
    }
  });

  test('tags heroes by their actual abilities, not a guess', () => {
    assert.equal(has(1, 'mana_burn'), true, 'Anti-Mage burns mana with Mana Break');
    assert.equal(has(32, 'invisibility'), true, 'Riki goes invisible with Permanent Invisibility');
    assert.equal(has(44, 'evasion'), true, 'Phantom Assassin gains evasion from Blur');
    assert.equal(has(89, 'illusions'), true, 'Naga Siren makes illusions with Mirror Image');
    assert.equal(has(2, 'disables'), true, "Axe's Berserker's Call forces enemies to attack him");
  });

  test("disables/silences carry whether BKB blocks them and Lotus/Linken's can reflect them", () => {
    // Axe's Berserker's Call pierces BKB and has no unit target - neither generic item helps.
    const axeCall = HERO_THREATS[2]?.find((entry) => tagOf(entry) === 'disables');
    assert.deepEqual(axeCall, { tag: 'disables', blockableByBkb: false, reflectable: false }, 'Berserker\'s Call pierces BKB and targets no unit');
    // Lion's Hex is a unit-targeted spell that doesn't pierce BKB - both generic items help.
    const lionHex = HERO_THREATS[26]?.find((entry) => tagOf(entry) === 'disables');
    assert.deepEqual(lionHex, { tag: 'disables', blockableByBkb: true, reflectable: true }, 'Hex is unit-targeted and does not pierce BKB');
  });
});
