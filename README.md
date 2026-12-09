# dota2-helper

Suggests Dota 2 items on your phone while you play. It reads your own hero, gold, items, and game clock through Dota's Game State Integration, and you enter the enemy heroes once per match.

This project is in early development. The plan and milestones are in [docs/mvp-plan.md](docs/mvp-plan.md).

## Run it

You need Node.js 24 or later.

```sh
npm install
npm start
```

Check the code before you push:

- `npm run typecheck` checks the types.
- `npm run lint` runs ESLint.
- `npm test` runs the tests.
