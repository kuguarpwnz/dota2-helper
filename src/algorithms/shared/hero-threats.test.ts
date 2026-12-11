import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { HERO_THREATS, type ThreatTag } from './hero-threats.ts';

const TAGS: ThreatTag[] = ['evasion', 'invisibility', 'illusions', 'magic_burst', 'physical_burst', 'disables', 'silences', 'healing', 'mana_burn'];

describe('HERO_THREATS', () => {
  test('covers most of the hero roster with only known tags', () => {
    const ids = Object.keys(HERO_THREATS).map(Number);
    assert.ok(ids.length > 100, `expected over 100 heroes, got ${ids.length}`);
    for (const [id, tags] of Object.entries(HERO_THREATS)) {
      assert.ok(Number.isInteger(Number(id)) && Number(id) > 0, `bad hero id ${id}`);
      for (const tag of tags) assert.ok(TAGS.includes(tag), `unknown tag ${tag} on hero ${id}`);
      assert.equal(new Set(tags).size, tags.length, `duplicate tag on hero ${id}`);
    }
  });

  test('tags heroes by their actual abilities, not a guess', () => {
    assert.deepEqual(HERO_THREATS[1]?.includes('mana_burn'), true, 'Anti-Mage burns mana with Mana Break');
    assert.deepEqual(HERO_THREATS[32]?.includes('invisibility'), true, 'Riki goes invisible with Permanent Invisibility');
    assert.deepEqual(HERO_THREATS[44]?.includes('evasion'), true, 'Phantom Assassin gains evasion from Blur');
    assert.deepEqual(HERO_THREATS[89]?.includes('illusions'), true, 'Naga Siren makes illusions with Mirror Image');
    assert.deepEqual(HERO_THREATS[2]?.includes('disables'), true, "Axe's Berserker's Call forces enemies to attack him");
  });
});
