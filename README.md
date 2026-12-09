# dota2-helper

Suggests Dota 2 items on your phone while you play. It reads your own hero, gold, items, and game clock through Dota's Game State Integration, and you enter the enemy heroes once per match.

This project is in early development. The plan and milestones are in [docs/mvp-plan.md](docs/mvp-plan.md).

## Run it

You need Node.js 24 or later.

```sh
npm install
npm start
```

While the app runs, open http://127.0.0.1:38240/debug to see the game state it reads from Dota.

## Record and replay a match

Start the app in dev mode to record every game state post from Dota:

```sh
npm run dev
```

Each run writes one file to the `recordings` folder. The app removes your account ID, Steam ID, player name, and auth token before it writes a post, and it replaces match IDs with placeholders. Git ignores this folder.

To send a recording back to a running app, start the app in another terminal and run:

```sh
npm run replay -- recordings/<file>.jsonl
```

Add `--speed 20` to replay 20 times faster than real time.

## Check the code

Check the code before you push:

- `npm run typecheck` checks the types.
- `npm run lint` runs ESLint.
- `npm test` runs the tests.
