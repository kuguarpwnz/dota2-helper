# dota2-helper MVP plan

This plan builds the first version of a helper that suggests Dota 2 items on your phone while you play.
The app reads your own hero, gold, items, and game clock from Dota's Game State Integration (GSI).
You enter the five enemy heroes and their positions once per match, plus your own position.
Suggestions come from STRATZ and OpenDota statistics and a small set of counter-item rules. There is no AI in this version.
The app runs on Windows, macOS, and Linux, finds Dota by itself, and writes the GSI config file for you.
M0 runs first, M1 and M4 run next, and M2, M3, M5, and M6 follow in that order.

## How to read this

One box is one unit of work. Every box names the evidence that checks it. A nested box is a sub-step of the box above it. Check a box only when its evidence exists, a file, a log line, a screenshot, a test run, or a SHA. The body is a how-to. The appendices explain and record.

This plan stays at milestone level on purpose. Before a milestone starts, we break it into PR-sized tasks and add the file lists and the detailed checks. Each milestone then runs `playbooks/feature.md` from poteto-mode, one milestone at a time. You review each milestone before the next one starts.

Tests alone are not sufficient verification. A milestone is done only when its unit and live boxes are all checked. Live boxes that need Dota run on your Windows PC. Everything else runs on this Mac first.

## Program checklist

### Settle these decisions before M1

Each decision has a default. The plan assumes the default until you say otherwise.

- [x] Decision 1, the launch option. Dota sends GSI data only when its launch options contain `-gamestateintegration`, and that setting lives in Steam, not in the config file. The default is to detect the missing option and show the exact steps with a copy button. The alternative is a button that writes the option into Steam's `localconfig.vdf` for you, which works only while Steam is closed. You accepted the default in chat on 2026-12-09.
- [x] Decision 2, the app window. The default is a page in your normal browser on the PC, opened at startup, plus a QR code in the terminal. The alternative is a desktop window app such as Electron. You accepted the default in chat on 2026-12-09.
- [x] Decision 3, how you start it. The default for the MVP is `npm start` from the cloned repo, with Node.js 24 or later installed. A single packaged `.exe` comes after the MVP. You accepted the default in chat on 2026-12-09.
- [x] Create a free STRATZ API token by signing in at stratz.com with Steam. Evidence is one successful query in M4.

### Run the milestones in order

- [ ] M0 runs first. Evidence is green CI on all three operating systems.
- [ ] M1 and M4 both start after M0 and do not touch the same code. Evidence is their own boxes.
- [ ] M2 starts after M1. M3 starts after M2.
- [ ] M5 starts after M2 and M4. M3 shows its output.
- [ ] M6 runs last.
- [ ] Start every live box on the Windows PC with a fresh `git pull`. M2, M5, and M6 also play one bot match there. Evidence is the note in each milestone's live box.

### For every milestone

- [ ] Break the milestone into PR-sized tasks and agree on them in chat before any code. Evidence is the task list.
- [ ] Run typecheck, lint, and tests before each push. Evidence is the CI run.
- [ ] Check the live boxes on the real surface, the Windows PC with Dota for game features and a phone for page features. Evidence is the note or screenshot each live box names.

## Set up the project skeleton (M0)

**Depends on.** None.

**Build.**

- [x] Create a TypeScript Node.js project with one start command, `npm start`.
- [x] Add typecheck, lint, and test commands.
- [x] Add a CI job that runs those commands on Windows, macOS, and Linux.
- [x] Push the project to the private GitHub repository `kuguarpwnz/dota2-helper` so the Windows PC can clone it.

**You see.**

- [x] `npm start` prints a startup line on this Mac, and the CI run is green on all three operating systems.

**Verify, unit.** Tests alone are not sufficient verification. A milestone is done only when its unit and live boxes are all checked.

- [x] One smoke test passes in CI on all three operating systems.

**Verify, live.** Tests alone are not sufficient verification. A milestone is done only when its unit and live boxes are all checked.

- [x] Clone the repository on the Windows PC, run `npm install` and `npm start`, and see the same startup line.

## Set up Dota for GSI with no manual config (M1)

**Depends on.** M0.

**Build.**

- [x] Find every Steam install on the machine.
  - [x] On Windows, read the `SteamPath` registry value and check the default Program Files folders.
  - [x] On macOS, check `~/Library/Application Support/Steam`.
  - [x] On Linux, check the native, Flatpak, and Snap Steam folders.
- [x] Read `steamapps/libraryfolders.vdf` in each Steam install and pick the library that lists app `570`, which is Dota 2.
- [x] Write the GSI config file into `game/dota/cfg/gamestate_integration/` with a random auth token. Running setup twice leaves the same file.
- [x] Ask Dota only for the data blocks the app uses, and set the update interval to about half a second. Valve says GSI can lower the frame rate, so the app asks for as little as it needs.
- [x] Read each Steam account's `localconfig.vdf` and check the Dota launch options for `-gamestateintegration`. Handle a missing option per decision 1.
- [x] Report setup as one status. Its values are Steam not found, Dota not installed, launch option missing, and ready.

**You see.**

- [x] On this Mac the status reads "Dota not installed", because Steam is installed here but Dota is not.
- [x] On the Windows PC the status reads "ready" once the launch option is set, and the config file exists in the Dota folder.

**Verify, unit.** Tests alone are not sufficient verification. A milestone is done only when its unit and live boxes are all checked.

- [x] Tests run the detector against fake Steam folders for each operating system. The cases are Dota in a second library on another drive, Dota missing, an existing config file, and a launch option line that already has other options.

**Verify, live.** Tests alone are not sufficient verification. A milestone is done only when its unit and live boxes are all checked.

- [ ] On the Windows PC, delete the config file, start the app, and confirm the app writes it again without asking anything.
- [x] On this Mac, confirm the status says Dota is not installed.

## Read the live game into one game state (M2)

**Depends on.** M1.

**Build.**

- [x] Accept GSI posts on `127.0.0.1` only, and reject any post without the auth token.
- [x] Parse each post into one game state with your hero, level, game clock, gold, net worth, GPM, inventory, backpack, stash, neutral item, account ID, and match ID. Parsing happens once, where the data enters the app.
- [x] Track the match as one state machine. Its phases are no game, hero selection, strategy time, pre-game, in progress, and post-game. A new match ID clears the previous match setup.
- [x] In dev mode, record every raw post to a file. Add a replay command that sends a recording back to the app at real speed or faster.

**You see.**

- [ ] A debug page shows the current game state and updates while a bot match runs.

**Verify, unit.** Tests alone are not sufficient verification. A milestone is done only when its unit and live boxes are all checked.

- [ ] Parser and state machine tests run on a recording from a real Windows bot match. The recording covers hero selection, laning with item buys, a death, and the end of the game.

**Verify, live.** Tests alone are not sufficient verification. A milestone is done only when its unit and live boxes are all checked.

- [ ] Windows checkpoint. Play a bot match on the PC with the app running in dev mode. Remove the account ID and player name from the recording, then commit it as a test fixture.
- [ ] Replay that recording on this Mac and see the same phases on the debug page.

## Show the app on the PC and the phone (M3)

**Depends on.** M2.

**Build.**

- [x] Serve one web page from the app. Open it in the PC's browser at startup and print a QR code in the terminal.
- [x] Listen on the local network with a long random token in the page address. The QR code carries the token, so the phone needs no typing. Requests without the token get no data.
- [x] Push every state change to all open pages over Server-Sent Events.
- [x] Build three screens.
  - [x] Setup status, from M1.
  - [x] Match setup, with your position and the five enemy heroes. Each enemy has a position picker. If the M4 data shows a hero's most played position, the picker starts there.
  - [x] Live view, with your hero, the clock, your gold, and the suggestion list from M5.
- [x] Keep the match setup per match ID, so a page reload or a second device shows the same picks.

**You see.**

- [ ] You scan the QR code with your phone, pick five enemies and their positions, and the PC page shows the same picks at once.

**Verify, unit.** Tests alone are not sufficient verification. A milestone is done only when its unit and live boxes are all checked.

- [x] Tests cover the token check and the match setup rules. The rules are five different enemy heroes and each position from 1 to 5 used once.

**Verify, live.** Tests alone are not sufficient verification. A milestone is done only when its unit and live boxes are all checked.

- [ ] Windows checkpoint. Start the app on the PC and open the page from a phone on the same Wi-Fi. Write down whether Windows asked to allow network access, and what you clicked.
- [ ] Replay a recording and watch the phone's live view follow it.

## Load item and hero data (M4)

**Depends on.** M0.

**Design.** Each statistics source is a provider. Algorithms never see a provider's own format, so providers and algorithms can be swapped independently.

- A provider lives in `src/providers/<name>/`. It downloads and caches its own answers, and its adapter turns them into the shared format. Adding a provider means one new folder and one line in the provider registry.
- The shared format describes item purchases on one hero as a slice.
  - A slice holds the hero, the patch, a label for crediting the data in reasons, and the download time. It does not name its provider.
  - It also holds the position and the rank groups it covers. Either is empty when the provider does not split by it.
  - Each row holds an item, a game-clock window with a start and an end, a game count, and a win count. The win count is empty when the provider has none.
- Each adapter maps its provider's time format into windows.
  - OpenDota's purchase timings come in buckets that end at 7:30, 10:00, 12:00, 15:00, 20:00, 25:00, and 30:00, so the 15:00 row becomes the window from 12:00 to 15:00. The counts fall from one bucket to the next, so the buckets are not running totals.
  - OpenDota's popularity phases become each phase's clock range. Its source code (`svc/util/queries.ts` in odota/core) counts the purchases in the hero's 100 most recent parsed matches. Start is up to 0:00 for items costing 600 or less. Early is 0:00 to 10:00 for items costing 500 or more. Mid is 10:00 to 25:00 for items costing 1,000 or more. Late is from 25:00 for items costing 2,000 or more. Popularity has no win counts.
  - STRATZ's `itemFullPurchase` has one row per item and game minute. The app reads the row for minute 14 as the window from 14:00 to 15:00. `itemBootPurchase` has no minute rows. Its `time` is the total purchase time in seconds over its matches, and `timeAverage` is the mean. The app puts each boots row in the minute of that mean, so Power Treads take their place in the build order. `itemStartingPurchase` has no time, so it covers the window up to 0:00.
- The system only loads slices and hands every slice for your hero to every algorithm. It never interprets windows. Algorithms never know which provider a slice came from. They choose slices by what each one covers, such as preferring a slice for your position and rank and falling back to one for all positions, and they read windows in their own way. Swapping or adding a provider changes no algorithm.
- A lint rule stops files in `src/algorithms/` from importing `src/providers/`, and stops the reverse.

**Build.**

- [x] Write the shared slice format, the provider registry, and the lint rule. Move the OpenDota statistics into `src/providers/opendota/` with an adapter.
- [x] With your token, run the STRATZ queries by hand before writing any parser. Confirm the field names, the unit of `time`, and the sample sizes for one hero and position in one week. Evidence is the saved responses in `src/data/fixtures/stratz/`, next to the queries that produced them.
- [x] Download the hero and item constants from OpenDota. They have names, image paths, item costs, components, and recipe costs. Cache them on disk and refresh them when OpenDota reports a new patch.
- [x] Load hero and item images from the Steam CDN, using the image paths in the OpenDota constants.
- [x] Add a settings field for the STRATZ token. The token stays on this machine.
- [x] Download item statistics from STRATZ with `itemStartingPurchase`, `itemFullPurchase`, and `itemBootPurchase`, filtered by hero, position, and rank bracket. Each row has an item, a time, a match count, and a win count. Fetch a hero the first time you play it, and cache the result per hero, position, bracket, and patch.
- [x] Send `User-Agent: STRATZ_API` with every STRATZ request, because Cloudflare blocks requests without it.
- [x] When there is no STRATZ token, fall back to OpenDota. Its item popularity has purchase counts per game phase from the hero's 100 most recent parsed matches, and its item timings have win rates for items that cost 1,400 gold or more. Neither has positions.
- [x] Use the Divine and Immortal bracket for every player, so the app copies the builds of the best players. When a hero and position has fewer than 300 Divine–Immortal games in the week, the app adds the next rank group down, Legend–Ancient and then Crusader–Archon, until there are 300 games, and uses all ranks as the last step. The slice label names the range, such as "Legend–Immortal". Witch Doctor mid had 78 Divine–Immortal games and a different build, while 684 games from Divine to Legend gave the same build as all ranks. The app looks up no rank, so the account ID stays on the PC. Appendix A has the measurements behind this choice.
- [ ] Bundle a small data snapshot in the repository, so the app works offline and the tests never call the network.

**You see.**

- [ ] The settings page shows the current patch, the rank groups in use for your hero, such as Divine–Immortal or Legend–Immortal, and the time of the last data download.

**Verify, unit.** Tests alone are not sufficient verification. A milestone is done only when its unit and live boxes are all checked.

- [x] Parser tests run on saved STRATZ and OpenDota responses. A response in an unexpected shape fails the parse with a clear message instead of reaching an algorithm.
- [x] Adapter tests turn saved OpenDota and STRATZ responses into slices and check their windows, counts, positions, and brackets.

**Verify, live.** Tests alone are not sufficient verification. A milestone is done only when its unit and live boxes are all checked.

- [ ] With your real STRATZ token, download data for one hero and position. Compare three items with the same hero page on the STRATZ website and write down the numbers.

## Suggest items from rules and statistics (M5)

A first prototype runs ahead of the runner. `src/algorithms/build-order.ts` shows the next three build items on the phone, with ownership and gold, and the app calls it directly on every update. The runner, counters, and "Popular now" come later and take it over.

**Depends on.** M2 and M4. M3 shows the result.

**Design.** The logic that decides what to buy is not one engine. It is a set of algorithms, and each one is written on its own. Each gives its own list, and the phone shows every enabled one under its name, so you decide which to follow.

- An algorithm is one file in `src/algorithms/`. It exports an id, a name, a one-line summary, a time limit, the shortest gap between its runs, and an async `suggest(input, signal)` function that resolves to a ranked list.
- `suggest` is async, so an algorithm may take its time. An AI algorithm that asks the local Claude CLI and needs several seconds fits the same shape as a rule-based one. All game data arrives in its input, and it never reads app state or other algorithms, so any algorithm can be tested and replayed on its own.
- Rule-based algorithms are also pure. They never read the network, files, or the clock, so the same input always gives the same list. An algorithm that needs an outside tool, such as the Claude CLI, gets it through the host seam, so its tests use a fake.
- The app builds one typed input for all algorithms.
  - It holds your hero and position, the clock, your gold, and the items you own, including Scepter and Shard.
  - It holds whether you are alive and your buyback cost.
  - It holds the enemy heroes and their positions.
  - It holds the hero and item lists, and every statistics slice loaded for your hero, in the shared format from M4. Today those slices come from OpenDota, plus STRATZ when you have a token.
  - An algorithm that lacks the data it needs returns fewer suggestions or none, never an error.
- The output is a ranked list of up to 10 suggestions. Each one has an item, a score, a one-line reason, its cost, the gold you still need, and either "buy now" or "save for". The runner picks the 3 the phone shows.
- One registry file lists the algorithms. Adding an algorithm means one new file and one line in the registry, with no other code changes.
- Shared helpers live in `src/algorithms/shared/`. They cover ownership and components, gold math, the hero threat table, and the counter item map. Algorithms may use them and do not have to.
- The runner runs each enabled algorithm on its own.
  - A slow algorithm never delays the other algorithms or the live view.
  - An algorithm has at most one run at a time. Game updates that arrive during a run are merged, and when the run ends the algorithm runs once more with the latest input.
  - An algorithm may set a gap between runs, such as 30 s for an AI algorithm, so it is not asked twice a second. Rule-based algorithms run on every update.
  - A run that passes the algorithm's time limit is aborted through the signal. The limit defaults to 200 ms, and an AI algorithm may ask for up to 60 s.
  - A run that throws, times out, or names an unknown item is dropped and logged once. That algorithm keeps its previous list, and the others still show.
- Lists stay stable, so the phone does not flicker. The runner applies the last three rules below to every algorithm, an AI one included.
  - Rule-based algorithms run on every update, about once a second, but their list changes only when something that matters to them changes. For example, you buy or sell an item, your gold crosses an item's cost, the enemy setup changes, or you die. An algorithm that reads statistics by time window also changes when the clock moves into the next window it uses. How it reads windows is its own logic, and the runner knows nothing about them.
  - Finish what you started. Once you hold a component of an item the phone showed, that item stays on top, marked "Finish", until you complete it. It goes away early only if the algorithm drops it from its full list of 10.
  - A new item takes a shown item's place only when it scores at least 15% higher, so near ties do not swap back and forth.
  - The phone redraws a list only when it changes.
- Each result carries the game time it was made for. The phone shows that an algorithm is still thinking, and how old its list is, such as "as of 12:30". A list from an earlier match never shows.
- An AI algorithm comes after the MVP, which has no AI. This design only makes room for it.
- Item order stays simple in the MVP. The build is the items Divine–Immortal players of your hero and position buy in at least half their games, in the order of their usual purchase minute. For Anti-Mage carry that is roughly Magic Wand, Power Treads, Battle Fury, Yasha, Manta Style, Eye of Skadi, and Skull Basher.
- The next item is the first one in the build that you do not own, whatever the clock says. A late core item stays next. Battle Fury at minute 25 still comes before Manta Style, because skipping it leaves you weaker for the rest of the game. You follow the Immortal build, just later than Immortals do.
- The app does not learn build order from single matches. Appendix B says why.
- The one-half threshold is a first guess. `npm run compare` shows what changing it does.

**Build.**

- [ ] Write the algorithm input and output types, the registry, and the runner. The runner runs each algorithm on its own, merges updates that arrive during a run, honors each algorithm's gap and time limit, and aborts late runs.
- [x] Shared helper, ownership. Skip items you own or have built into a bigger item, and count the components you hold toward an item's cost.
- [x] Shared helper, gold. Mark each item "buy now" or "save for". When the full item is out of reach, show the next component you can afford.
- [x] Shared helper, build order. List the build items of your hero and position in order, and return the first one you do not own.
- [ ] Algorithm 1, "Popular now," is the baseline. It ranks the items players of your hero buy around the current minute and skips what you own. Every other algorithm must beat it.
- [x] Algorithm 2, "Stats and counters," follows three rules and uses the shared helpers. `src/algorithms/stats-and-counters.ts`; not yet wired to the phone, which needs the tab bar below.
  - [x] Rule 1, the build order. Put the next build item first and the build items after it next, in order. The clock does not move a build item.
  - [x] Rule 2, counters. Tag each enemy hero with threats such as evasion, invisibility, illusions, magic burst, physical burst, disables, silences, healing, and mana burn. Weight each threat by the enemy's position, so a position 1 threat counts more than a position 5 threat. Map each threat to its counter items. An item two enemies' threats both call for outscores one only one enemy calls for.
  - [x] Rule 3, fit. Keep a counter item only if players of your hero and position buy it often enough. This rule keeps Assault Cuirass off Crystal Maiden.
- [x] Build the hero threat table. `npm run generate:hero-threats` tags each hero from OpenDota's own ability data (behavior, damage type, and description text), not a hand guess, and writes `src/algorithms/shared/hero-threats.ts`. Covers all current heroes. Spot-checked against known kits (Riki's invisibility, Phantom Assassin's evasion, Naga Siren's illusions, Axe's taunt) while tuning the rules; some rows may still be off for less common wording and are correctable by refining a rule and regenerating, not by hand-editing the table.
- [ ] Add `npm run compare -- <recording>`, a developer tool. It replays a recorded match through every algorithm and prints their suggestions side by side, once per game minute. A change to an algorithm then shows exactly what it changed, without playing a match.
- [ ] The phone shows every enabled algorithm as its own short list under its name. All algorithms are enabled by default, and a switch on the phone turns each one off or on. The choice is saved like the match setup.
- [x] Under the suggestions, show a footer that credits the data sources in use, with links, for example "Data from STRATZ and OpenDota". The free STRATZ token terms ask for a link back.

**You see.**

- [ ] During a replayed match, the live view shows three items with one-line reasons from each enabled algorithm. The list changes when your gold, the clock, or your items change.
- [ ] Turning an algorithm off removes its list, and turning it back on brings the list back.

**Verify, unit.** Tests alone are not sufficient verification. A milestone is done only when its unit and live boxes are all checked.

- [ ] Shared contract tests run every registered algorithm automatically, so a new algorithm gets them for free. An algorithm must never suggest an item you own, and must name only known items. It must give a reason for each suggestion and finish within its own time limit. A rule-based algorithm must also return the same output for the same input.
- [ ] Runner tests use a fake algorithm that takes 5 s.
  - [ ] It never delays a fast algorithm.
  - [ ] Ten updates during its run lead to exactly one more run, with the latest input.
  - [ ] Passing its time limit aborts the run through the signal and keeps its previous list.
  - [ ] A list it finishes after a new match starts is dropped.
  - [ ] The other algorithms keep showing when one throws, times out, or names an unknown item.
- [ ] Stability tests run on the runner with a fake algorithm.
  - [ ] Gold rising every second, with nothing else changing, keeps the shown list the same.
  - [ ] Buying a component of a shown item keeps that item on top, marked "Finish", until you complete it.
  - [ ] A new item that scores 10% higher does not replace a shown one, and one that scores 20% higher does.
- [ ] Table tests for "Stats and counters" run one scenario each.
  - [x] Sven against Phantom Assassin lists an evasion counter that Sven players buy, such as Monkey King Bar.
  - [x] Crystal Maiden against Phantom Assassin does not list Assault Cuirass.
  - [x] A component you hold lowers the gold still needed for its parent item.
  - [ ] With no STRATZ token, both algorithms still return suggestions from OpenDota data, and "Stats and counters" still applies the counter rules.
  - [x] Anti-Mage carry at minute 25 without Battle Fury lists Battle Fury first.
  - [x] Anti-Mage carry with Battle Fury and Yasha lists Manta Style first.

**Verify, live.** Tests alone are not sufficient verification. A milestone is done only when its unit and live boxes are all checked.

- [ ] Windows checkpoint. Play a bot match with the phone open and both algorithms shown. Write down each suggestion, whether it made sense, and which algorithm did better. That list feeds the backlog after the MVP.
- [ ] Run `npm run compare` on that match's recording and keep the output next to the notes.

## Make the first run work without help (M6)

**Depends on.** M3 and M5.

A first slice runs ahead of M5, the same way the M5 build-order prototype runs ahead of its own runner. The PC page now opens on a slide show instead of the setup box: find Dota, add the launch option, add a STRATZ token, and connect your phone. Each slide is skipped when its own check already passes, and a slide you skip or finish stays skipped or finished after you close and reopen the app, so a later run picks up where you left off. The QR code moved from the main page into Settings, since the page no longer needs it once onboarding is done.

**Build.**

- [x] Add a first-run flow on the PC page that walks through finding Dota, the launch option, the STRATZ token, and connecting your phone. Skip a step whose check already passes, and remember a step you skip or finish so a later run resumes instead of repeating it.
- [ ] Show a clear message for each failure the user can fix. The cases are no STRATZ token, no network, Dota closed, and the phone blocked by the firewall.
- [x] Write the README steps for Windows, macOS, and Linux.

**You see.**

- [ ] A fresh clone on the Windows PC goes from `npm start` to suggestions on the phone by following only the page and the README.

**Verify, unit.** Tests alone are not sufficient verification. A milestone is done only when its unit and live boxes are all checked.

- [ ] Tests cover each failure message, using the fake Steam folders from M1 and the saved responses from M4.

**Verify, live.** Tests alone are not sufficient verification. A milestone is done only when its unit and live boxes are all checked.

- [ ] Windows checkpoint. Delete the app's cache and settings, clone into a new folder, and play one bot match from the README alone. Write down every point where you got stuck.

## Close the program

- [ ] Every box above is checked with its evidence.
- [ ] Turn the M5 and M6 notes into the backlog for the next version.

## Appendix A. Prototype evidence

The prototypes are throwaway scripts in this session's temporary scratch folder, not in the repository. Each finding says whether it was measured, read in docs or code, or is still unproven.

**Steam and Dota detection works on macOS.** Measured. A script found the Steam folder at `~/Library/Application Support/Steam`, parsed `libraryfolders.vdf`, and reported one library with no app `570`. That result is correct, because Dota is not installed on this Mac.

**Dota needs the `-gamestateintegration` launch option.** Read in search results from three sources, the Overwolf support guide, the Dota Coach FAQ, and the MrBean355 GSI wiki. The reference tool's README asks for the same option.

**Steam stores the launch option in `localconfig.vdf`.** Measured. The path inside the file is `UserLocalConfigStore`, `Software`, `Valve`, `Steam`, `apps`, `570`, `LaunchOptions`. On this Mac the `570` entry exists but has no launch options. Writing the option while Steam is closed is unproven.

**STRATZ needs a token for every request.** Measured. Without a `User-Agent` header, Cloudflare answers 403 with a challenge page. With `User-Agent: STRATZ_API`, the request reaches STRATZ, which answers 403 and asks for a bearer token. Schema introspection gets the same answer.

**The STRATZ item queries take hero, position, and bracket.** Measured with your token on 2026-12-10, for Anti-Mage carry.

- `itemFullPurchase`, `itemStartingPurchase`, and `itemBootPurchase` sit under `heroStats`. Each takes `heroId`, `week`, `bracketBasicIds`, and `positionIds`, and `itemFullPurchase` also takes `minTime`, `maxTime`, and `matchLimit`.
- Rows carry `itemId`, `instance`, `matchCount`, and `winCount`. Full and boot rows also carry `time`, and boot rows carry `timeAverage`.
- Brackets are `HERALD_GUARDIAN`, `CRUSADER_ARCHON`, `LEGEND_ANCIENT`, and `DIVINE_IMMORTAL`, plus `UNCALIBRATED`, `FILTERED`, and `ALL`. Positions are `POSITION_1` to `POSITION_5`, plus `UNKNOWN`, `FILTERED`, and `ALL`.
- Without `week`, an answer covers the latest week. `week` counts whole weeks since January 1, 1970, so week 2970 ran from December 3 to December 10, 2026.
- Each row repeats the position asked for, but its bracket always reads `UNCALIBRATED`. The app keeps the bracket it asked for instead of reading it back.
- `itemFullPurchase` and `itemStartingPurchase` leave out rows under about 250 matches. For an item bought at scattered minutes that hides most of its matches. Anti-Mage's Moon Shard showed 2,181 matches instead of 6,559. `itemFullPurchase` takes `matchLimit: 0` to keep every row, and the app sends it. `itemStartingPurchase` has no such setting, so starting items bought in under about 250 matches a week stay out.
- The samples are large. For Anti-Mage carry in Legend and Ancient in week 2970, 68,301 matches start with Quelling Blade and 73,251 buy Power Treads. Battle Fury's busiest minute, 14, has 13,502 matches. All ranks together have 2.5 times as many purchases.
- Late items show higher win rates, 61% for Eye of Skadi against 47% for Battle Fury, most likely because only longer, winning games reach them. Algorithms must not read that as a better item.

**Rank groups buy nearly the same core items, at a different pace.** Measured on 2026-12-10 for the week of December 3 to 10, 2026.

- Anti-Mage carry buys Battle Fury, Yasha, and Manta Style in 93% to 100% of games in every rank group. Late items shift. Eye of Skadi is in 34% of Herald–Guardian games and 57% of Divine–Immortal games.
- Supports and mids differ more. Crystal Maiden support buys Glimmer Cape in 65% of Herald–Guardian games and 40% of Divine–Immortal games, and Aghanim's Scepter in 51% and 26%. Invoker mid buys Kaya in 59% and 73%.
- Divine–Immortal players finish items sooner. Their Anti-Mage carries finish Battle Fury around minute 14 against 16 in Herald–Guardian, Manta Style around 21 against 24, and Eye of Skadi around 30 against 36.
- Divine–Immortal samples stay large. In that week Anti-Mage carry had about 21,600 games, Crystal Maiden support about 13,000, and Invoker mid about 31,400.
- Each rank group's win rates describe games against that rank group, so no measurement shows that Immortal item choices win more in lower ranks. Copying them is a choice, made on 2026-12-10.

**OpenDota has item costs and recipes but no position data.** Measured. The item constants hold 522 items with cost, components, and category. Of the built items, 87 cost their components plus a recipe, and 36 cost exactly their components. Item popularity is counts only, from the hero's 100 most recent parsed matches. Item timings have win rates without positions, and small samples, such as 12 games for one item at one time.

**OpenDota allows 60 calls a minute and 3,000 a day without a key.** Measured from the response headers. One explorer query counts as 10 calls.

**OpenDota returns a rank for an account ID.** Measured on a public pro account, which returned `rank_tier` 80.

**Item and hero images load from the Steam CDN.** Measured. The image paths in the OpenDota constants work on `cdn.steamstatic.com`.

**Still unproven.** The GSI data from a real match as a player, which M2 records. The Windows Firewall prompt, which M3 records. The Linux Steam folders on a real machine.

## Appendix B. Alternatives rejected

**Fork the Dota2-help-tool repository.** Its source is safe, but its engine is a set of hand-written rule tables with a Chinese-first interface, packaged as an Electron app. Starting fresh costs little, and the MIT license lets us copy the three parts worth keeping. Those parts are the GSI config install with an auth token, the phone page opened by QR code, and the hero threat list.

**A desktop window app with Electron.** It adds about 100 MB, per-OS packaging, and a second process model for no MVP feature. A page in the normal browser does the same job. Decision 2 can still pick it.

**Read enemy items from Steam's live match API or from the screen.** The live match API can show items bought in the fog of war. That is hidden information, and Valve has banned players over a tool that gave hidden information about opponents. Screen reading is fragile and also outside what Valve supports. The MVP uses only your own GSI data and what you type.

**Scrape Dota2ProTracker.** It has no public API, so scraping breaks without warning. STRATZ covers the same need with an API.

**Use OpenDota alone.** OpenDota item popularity has purchase counts by game phase but no win rates and no positions. It stays as the fallback when there is no STRATZ token.

**Rank items by raw win rate.** Players buy luxury items when they are already winning, so raw buyer win rate rewards the wrong items. The build order uses how often Divine–Immortal players buy an item, not its win rate.

**Learn build order from single matches.** Measured on 2026-12-10 with a free STRATZ token, and rejected for the MVP. It would answer what players buy after skipping an item, which the weekly statistics cannot. The data is the blocker.

- The free token allows 2,000 requests an hour and 10,000 a day. STRATZ answers 25 full matches in one request, about 8 KB each, purchases included.
- There is no free way to list unbiased recent matches of one hero.
  - STRATZ guides return only the 10 newest matches per filter, with no paging. All 25 checked were Divine or Immortal wins that had Battle Fury.
  - STRATZ's query for many matches at once answers "User is not an admin."
  - OpenDota's public match list shows every team as `[0,0,0,0]`. Its hero search returns only the 10 newest matches, and its SQL explorer holds only pro matches, 164 Anti-Mage games in 90 days.
- Research needs far more data. [Dallmann et al. 2022](https://arxiv.org/abs/2201.08724) parsed 348,642 ranked matches to predict the next item from earlier purchases. The best model had the right item in its top 3 74% of the time, against 29% for the most popular items. It copies what players do and ignores the clock, gold, and enemies. [TTIR](https://arxiv.org/abs/2007.15236) adds team and role context. [A 2024 Aalto thesis](https://sal.aalto.fi/publications/pdf-files/theses/mas/tjal24a_public.pdf) estimates win probability from the game state in League of Legends, which can judge an item by how much it raises that. Each needs full match records.
- A later project could collect matches every day for each patch and train on them. Until then the app keeps you on the Immortal build order, late or not.

## Appendix C. Risks

**The GSI data in a real match differs from the library docs.** Lands in M2. The first Windows checkpoint records a real bot match before any parser work depends on guesses.

**The STRATZ schema changes.** Lands in M4. Third-party projects logged STRATZ field changes in July, August, and September 2026. The app parses STRATZ responses in one place, fails with a clear message, and falls back to the bundled snapshot and OpenDota.

**STRATZ rate limits.** Lands in M4. The app fetches one hero and position at a time, the first time you play it, and caches the result per patch.

**Windows Firewall blocks the phone.** Lands in M3. The M3 checkpoint records what Windows asks, and M6 turns that into a message on the PC page.

**The launch option is missing.** Lands in M1. Without `-gamestateintegration`, Dota sends nothing and the app looks broken. The setup status names this case directly.

**GSI lowers the frame rate.** Lands in M1. The config asks for few data blocks at a half-second interval. If you notice lower FPS, raise the interval.

**Several Steam accounts on one PC.** Lands in M1. The launch option check reads every account's `localconfig.vdf`, not only the first one.

**Recordings hold personal data.** Lands in M2. GSI posts carry your account ID and name. The recorder strips both before a recording becomes a fixture.

**Linux has no live check.** Lands in M1 and M6. There is no Linux machine with Dota in this setup, so CI tests the Linux Steam folder layouts with fake folders only.

## Appendix D. Links and reading list

Read these before the milestone they serve.

- Before M1 and M2, read the [Dota2GSI library README](https://github.com/antonpup/Dota2GSI) for the GSI data blocks, and the [MrBean355 GSI library guide](https://github.com/MrBean355/dota2-gsi/wiki/Library-Guide) for what Dota sends while you play.
- Before M1 and M3, read the [Dota2-help-tool repository](https://github.com/skylangy/Dota2-help-tool) for the parts we copy. Those parts are `server/setup.cjs`, `server/phone-bridge.cjs`, and `server/lineup.cjs`.
- Before M4, read the STRATZ token limits and terms in [STRATZ knowledge base issue 15](https://github.com/STRATZ-Esports/knowledge-base/issues/15). Then read the query shapes in [StratzModels](https://github.com/ekrug3r/StratzModels) and the November 2026 script [coach-bracket-items.mjs](https://github.com/qianhaoq/dota2.ai/blob/main/scripts/coach-bracket-items.mjs).
- Before M4, read the OpenDota API reference at docs.opendota.com for `constants`, `itemPopularity`, and `scenarios/itemTimings`.
