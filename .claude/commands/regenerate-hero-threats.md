---
description: Review HERO_THREATS against real OpenDota ability text, hero by hero, and fix gaps
---

`src/algorithms/shared/hero-threats.ts` tags every hero with threats (evasion, invisibility, illusions, magic_burst, physical_burst, disables, silences, healing, mana_burn) so `suggestCounters()` can pick items against them. Those tags come from `npm run generate:hero-threats`, which checks each ability's real OpenDota text against a fixed set of rules: a few are mechanical field checks (magic_burst, physical_burst, and `channeled` once added), the rest are keyword regexes (evasion, invisibility, illusions, disables, silences, healing, mana_burn). Keyword regexes miss real cases — e.g. Enigma's Malefice description says "repeatedly stunned", but the regex only matches `stuns?`, so Enigma's `disables` tag is silently missing.

This command does not re-derive the table from scratch. The committed tags are the baseline, already real data, not a guess — this is a review pass that only adds or corrects what the baseline got wrong or missed, by reading the real ability text a human (or a keyword rule) could misparse. Treat every existing tag as correct unless the real text says otherwise.

## Steps

1. Run `npm run fetch:hero-ability-data`. This refreshes `generated/hero-ability-data.json` (gitignored, regenerate on every run) with, per hero: `currentTags` (today's baseline from the committed table) and `abilities` (each one's real `dname`, `desc`, `behavior`, `dmgType`, and any `structuralTags` already proven by a plain field check, not a guess).

2. For each hero in that file, spawn one subagent (one hero per subagent, not one ability per subagent — a hero only has a handful of abilities, so this stays cheap). **Use the cheapest available model for these subagents** (e.g. `haiku`) — this is a narrow, bounded classification task per hero, not open-ended reasoning, and running 100+ of them should be cheap.

   Give each subagent exactly:
   - The hero's name and its `currentTags`.
   - The hero's abilities verbatim (name, dname, desc, behavior, dmgType, structuralTags) — nothing else.
   - The definitions below for the 7 keyword-based tags.
   - An explicit instruction: classify only from the given text. Never use outside knowledge of the hero, the game, or the current patch — if the given description doesn't say it, don't tag it. If a tag is already in `currentTags` and the given text still supports it, leave it alone; only report additions or removals you can point to specific text for.

   Tag definitions to give the subagent:
   - `evasion` — this ability lets the hero dodge incoming attacks outright (a chance to be missed), not damage reduction or a defensive buff of another kind.
   - `invisibility` — this ability turns the hero (or an ally/unit) invisible.
   - `illusions` — this ability creates illusions/copies of the hero or another unit.
   - `disables` — this ability stuns, roots, hexes, leashes, tethers, taunts, or otherwise stops a unit from acting, for any duration, dealt as a single hit or repeated instances.
   - `silences` — this ability silences (blocks spell-casting) a unit.
   - `healing` — this ability restores health to a unit (the hero, an ally, or a summon).
   - `mana_burn` — this ability removes or burns a target's mana.

   Ask the subagent to answer with a short fenced JSON block, one entry per tag it is adding or removing, each with the ability name and the exact quoted phrase that justifies it:
   ```json
   { "add": [{ "tag": "disables", "ability": "enigma_malefice", "quote": "repeatedly stunned" }], "remove": [] }
   ```
   An empty `add`/`remove` means the baseline already matches the real text for that hero.

3. Collect every subagent's `add`/`remove` list. Before writing anything, skim the list yourself for anything that looks like a stretch (a quote that doesn't clearly support the tag) and drop it rather than applying it blind.

4. Apply the real corrections to `src/algorithms/shared/hero-threats.ts` by hand (small, reviewable diff) rather than regenerating the whole file — keep each hero's trailing `// DisplayName` comment, and prefer extending it with the quote that justified the change for anything non-obvious.

5. Run `npx tsc --noEmit`, `npm run lint`, `npm test`. Spot check a handful of the changed heroes' entries against the OpenDota text directly before committing.

## Scope

This only touches the 7 keyword-based tags against the existing `ThreatTag` union. It does not invent new tags (like `channeled`) and does not touch anything outside `hero-threats.ts` — that's a separate decision.
