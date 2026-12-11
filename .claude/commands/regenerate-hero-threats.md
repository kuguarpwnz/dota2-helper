---
description: Review HERO_THREATS against real OpenDota ability text, hero by hero, and fix gaps
---

`src/algorithms/shared/hero-threats.ts` tags every hero with threats (evasion, invisibility, illusions, magic_burst, physical_burst, disables, silences, healing, mana_burn) so `suggestCounters()` can pick items against them. Those tags come from `npm run generate:hero-threats`, which checks each ability's real OpenDota text against a fixed set of rules: a few are mechanical field checks (magic_burst, physical_burst, and `channeled` once added), the rest are keyword regexes (evasion, invisibility, illusions, disables, silences, healing, mana_burn). Keyword regexes miss real cases — e.g. Enigma's Malefice description says "repeatedly stunned", but the regex only matches `stuns?`, so Enigma's `disables` tag is silently missing.

This is a full re-derivation of the 7 keyword-based tags, not a patch. A subagent asked to classify a hero's abilities independently from the real text will naturally land on tags that differ from today's regex output in both directions — that's not a special "add/remove" mode, it's just what classifying from scratch looks like when the old method was keyword matching. Don't pretend otherwise by framing it as preserving a trusted baseline: the committed table is only useful afterward, as a diff to sanity-check what changed.

## Steps

1. Run `npm run fetch:hero-ability-data`. This refreshes `generated/hero-ability-data.json` (gitignored, regenerate on every run) with, per hero: `currentTags` (today's regex-derived tags, kept only for the diff in step 4) and `abilities` (each one's real `dname`, `desc`, `behavior`, `dmgType`, and any `structuralTags` already proven by a plain field check, not a guess).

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
   - `disables` — this ability stuns, roots, hexes, leashes, tethers, taunts, or otherwise stops a unit from acting, for any duration, dealt as a single hit or repeated instances.
   - `silences` — this ability silences (blocks spell-casting) a unit.
   - `healing` — this ability restores health to a unit (the hero, an ally, or a summon).
   - `mana_burn` — this ability removes or burns a target's mana.

   Ask the subagent to answer with a short fenced JSON block: the hero's complete tag list, each entry with the ability name and the exact quoted phrase that justifies it:
   ```json
   { "tags": [{ "tag": "disables", "ability": "enigma_malefice", "quote": "repeatedly stunned" }] }
   ```
   An empty list means none of the 7 tags apply to this hero.

3. Collect every subagent's full tag list. Diff each one against that hero's `currentTags` purely to see what changed. Before writing anything, skim for anything that looks like a stretch (a quote that doesn't clearly support the tag) and drop it rather than applying it blind.

4. Write the corrected tag list into `src/algorithms/shared/hero-threats.ts` (combined with the unrelated structural tags, which this command doesn't touch), keeping each hero's trailing `// DisplayName` comment. Note the quote for anything that changed from `currentTags`, so the diff is reviewable.

5. Run `npx tsc --noEmit`, `npm run lint`, `npm test`. Spot check a handful of the changed heroes' entries against the OpenDota text directly before committing.

## Scope

This only touches the 7 keyword-based tags against the existing `ThreatTag` union. It does not invent new tags (like `channeled`) and does not touch anything outside `hero-threats.ts` — that's a separate decision.
