---
description: Review HERO_THREATS against real OpenDota ability text, hero by hero, and fix gaps
---

`src/algorithms/shared/hero-threats.ts` tags every hero with threats (evasion, invisibility, illusions, magic_burst, physical_burst, disables, silences, healing, mana_burn) so `suggestCounters()` can pick items against them. `magic_burst`/`physical_burst` are a mechanical field check (damage type + behavior, see step 1). The other 7 are classified by a subagent reading each hero's real ability text, per this command — not a keyword regex (an earlier regex-based generator missed real cases, e.g. Enigma's Malefice description says "repeatedly stunned" but a `stuns?` regex wouldn't match it; it's been replaced by this command and no longer exists).

This is a full re-derivation of the 7 keyword-based tags, not a patch. A subagent asked to classify a hero's abilities independently from the real text will naturally land on tags that differ from the currently committed ones in both directions. Don't frame it as preserving a trusted baseline: the committed table is only useful afterward, as a diff to sanity-check what changed.

## Steps

1. Run `npm run fetch:hero-ability-data`. This refreshes `generated/hero-ability-data.json` (gitignored, regenerate on every run) with, per hero: `currentTags` (today's committed tags, kept only for the diff in step 4) and `abilities` (each one's real `dname`, `desc`, `behavior`, `dmgType`, `bkbPierces`, and any `structuralTags` already proven by a plain field check, not a guess).

2. For each hero in that file, spawn one subagent (one hero per subagent, not one ability per subagent — a hero only has a handful of abilities, so this stays cheap). **Use the cheapest available model for these subagents** (e.g. `haiku`) — this is a narrow, bounded classification task per hero, not open-ended reasoning, and running 100+ of them should be cheap.

   Give each subagent exactly:
   - The hero's name.
   - The hero's abilities verbatim (name, dname, desc, behavior, dmgType, structuralTags) — nothing else. Do **not** give it `currentTags`; it should classify cold, not anchor to the existing table.
   - The definitions below for the 7 keyword-based tags.
   - An explicit instruction: classify only from the given text. Never use outside knowledge of the hero, the game, or the current patch — if the given description doesn't say it, don't tag it.

   Tag definitions to give the subagent:
   - `evasion` — this ability lets the hero dodge incoming attacks outright (a chance to be missed), not damage reduction or a defensive buff of another kind.
   - `invisibility` — this ability turns the hero (or an ally/unit) invisible.
   - `illusions` — this ability creates illusions/copies of the hero or another unit.
   - `disables` — this ability stuns, roots, hexes, leashes, taunts, or otherwise stops an **enemy** unit from acting, for any duration, dealt as a single hit or repeated instances. Not an effect the hero's own abilities inflict on themself (e.g. a self-stun from falling off a destroyed perch is not a threat to the enemy), and not a keyword match on an ally-targeted ability (e.g. Io's Tether links Io to an *ally* for sustain-sharing; it only slows enemies who touch the link, which isn't a disable).
   - `silences` — this ability silences (blocks spell-casting) an **enemy** unit, same self/ally caveat as `disables`.
   - `healing` — this ability restores health to a unit (the hero, an ally, or a summon).
   - `mana_burn` — this ability removes or burns a target's mana.

   Ask the subagent to answer with a short fenced JSON block: the hero's complete tag list, each entry with the ability name and the exact quoted phrase that justifies it:
   ```json
   { "tags": [{ "tag": "disables", "ability": "enigma_malefice", "quote": "repeatedly stunned" }] }
   ```
   An empty list means none of the 7 tags apply to this hero.

3. Collect every subagent's full tag list. Diff each one against that hero's `currentTags` purely to see what changed. Before writing anything, skim for anything that looks like a stretch (a quote that doesn't clearly support the tag, or that describes an effect on the hero's own unit or an ally rather than an enemy) and drop it rather than applying it blind.

4. For every hero with at least one `disables` ability, look up each one's `bkbPierces` and `behavior` in `hero-ability-data.json` and combine them into one entry: `blockableByBkb` is true if any of the hero's disabling abilities has `bkbPierces: false`; `reflectable` is true if any has `'Unit Target'` in `behavior` (Lotus Orb/Linken's Sphere only reflect/block a spell cast at a unit - a `'No Target'`, `'Point Target'`, or `'AOE'` ability doesn't qualify even if it has an area effect). Do the same for `silences`. See the comment on `DisableEntry` in `hero-threats.ts` for why both properties matter independently.

5. Write the corrected tags into `src/algorithms/shared/hero-threats.ts`: plain tag strings for everything except `disables`/`silences`, which become `{ tag, blockableByBkb, reflectable }` (combined with the unrelated structural tags, which this command doesn't touch), keeping each hero's trailing `// DisplayName` comment. Note the quote for anything that changed from `currentTags`, so the diff is reviewable.

6. Run `npx tsc --noEmit`, `npm run lint`, `npm test`. Spot check a handful of the changed heroes' entries against the OpenDota text directly before committing.

## Scope

This only touches the 7 keyword-based tags against the existing `ThreatTag` union, plus the `blockableByBkb`/`reflectable` properties on `disables`/`silences` entries. It does not invent new tags (like `channeled`) and does not touch anything outside `hero-threats.ts` — that's a separate decision.
