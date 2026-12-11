# dota2-helper goals

dota2-helper suggests Dota 2 items on your phone while you play. It reads your hero, gold, items, and the game clock from Dota's Game State Integration, and you enter the enemy heroes and positions once per match. Suggestions come from OpenDota and STRATZ statistics and rule-based algorithms; no AI in this version.

## Goals

- Zero-config setup: find Dota 2 and write its GSI config automatically, on Windows, macOS, and Linux.
- One app, two screens: runs on the PC and mirrors to a phone on the same Wi-Fi.
- Item suggestions come from independent algorithms, each answering its own question (what to buy next, what counters the enemy draft, and so on). They are shown separately, never merged into one ranked list.
- Every Dota-specific fact an algorithm relies on, a hero's abilities, an item's mechanics, a counter relationship, comes from verified current-patch data, never guessed.
- A first run works end to end from `npm start` and the README alone, no hand-holding needed.
