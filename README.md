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

Dota sends the app an update at most once a second. To change that, set `DOTA2_HELPER_GSI_RATE` to a number of seconds from 0.1 to 10 before you start the app, for example `DOTA2_HELPER_GSI_RATE=2 npm start`. Then restart Dota 2 so it reads the new rate.

The app downloads item stats for your hero from OpenDota and saves them. At the start of each match it downloads them again if the saved copy is more than a day old. To change that, set `DOTA2_HELPER_STATS_REFRESH_HOURS` to a number of hours from 1 to 720. A new patch always starts a fresh download, and the app checks for one each time it starts.

## Open it on your phone

When the app starts, it opens its page in your PC's browser and prints a link and a QR code in the terminal. Your phone must be on the same Wi-Fi as the PC.

Scan the QR code with your phone's camera. It is in the terminal, and on the PC's page when the browser window is wide. The phone stays signed in after that, even when you restart the app.

On Windows, the first start can show a firewall prompt for Node.js. Click Allow for private networks, or the phone cannot open the page.

On Android, Chrome may ask to connect to nearby devices and show `ERR_LOCAL_NETWORK_PERMISSION_MISSING`. Tap Continue, then Allow, then reload the page. If you denied it before, open Android Settings, then Apps, Chrome, Permissions, and set Nearby devices to Allow.

Under Match setup, pick your position and the five enemy heroes with their positions. The picks show on every open page and clear when the next match starts.

The link holds the PC's network address. If the PC gets a new address, for example on another Wi-Fi, scan the new QR code.

## Add your STRATZ token

The best item statistics come from STRATZ, which needs your own free token. Open the settings with the gear button at the top of the page, on the PC or the phone. Under STRATZ token, follow the three steps and press Save. The app saves the token on the PC it runs on.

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
