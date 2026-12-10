export const PAGE_CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src data: https://cdn.cloudflare.steamstatic.com";

export type PageContent = {
  setupLines: string[];
  setupReady: boolean;
  phone: { url: string; qrSvg: string } | undefined;
};

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

function connectPanel(phone: PageContent['phone']): string {
  if (phone === undefined) {
    return '<p>No network address found, so only this PC can open the app.</p>';
  }
  return `<p>Scan this code with your phone. It must be on the same Wi-Fi as this PC.</p>
<div class="qr">${phone.qrSvg}</div>
<p class="url">${escapeHtml(phone.url)}</p>
<p>On Android, Chrome may ask to connect to nearby devices. Tap Continue, then Allow, then reload the page.</p>`;
}

export function renderPage({ setupLines, setupReady, phone }: PageContent): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<title>dota2-helper</title>
<style>
  * { box-sizing: border-box; }
  body { font: 16px/1.4 system-ui, sans-serif; margin: 0; padding: 1rem; background: #121417; color: #e6e6e6; overflow-wrap: anywhere; }
  header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.5rem; }
  h1 { font-size: 1.25rem; margin: 0; }
  h2 { font-size: 1rem; margin: 0 0 0.5rem; color: #9aa4b1; }
  section { background: #1c1f24; border-radius: 8px; padding: 0.75rem 1rem; margin-top: 1rem; }
  #badge { font-size: 0.875rem; padding: 0.25rem 0.6rem; border-radius: 999px; background: #3a3f47; }
  #badge[data-status="connected"] { background: #1f6f3f; }
  #badge[data-status="lost"] { background: #8a2a2a; }
  ul { margin: 0; padding-left: 1.25rem; }
  dl { display: grid; grid-template-columns: auto 1fr; gap: 0.25rem 1rem; margin: 0; }
  dt { color: #9aa4b1; }
  dd { margin: 0; }
  #connect { display: none; }
  [hidden] { display: none !important; }
  h3 { font-size: 0.875rem; margin: 0.75rem 0 0.375rem; color: #9aa4b1; font-weight: 600; }
  button { font: inherit; color: inherit; background: #2a2e35; border: 1px solid #3a3f47; border-radius: 6px; padding: 0.4rem 0.6rem; cursor: pointer; }
  button[aria-pressed="true"] { background: #1f6f3f; border-color: #2e9a59; }
  .positions { display: flex; flex-wrap: wrap; gap: 0.375rem; }
  .positions.compact { grid-area: positions; }
  .positions.compact button { min-width: 2.25rem; padding: 0.3rem 0; }
  #enemies { list-style: none; margin: 0; padding: 0; }
  .enemy { display: grid; grid-template-columns: 40px minmax(0, 1fr) auto; grid-template-areas: "portrait name remove" "portrait positions positions"; gap: 0.25rem 0.5rem; align-items: center; padding: 0.5rem 0; border-top: 1px solid #2a2e35; }
  .portrait { grid-area: portrait; width: 40px; height: 40px; object-fit: cover; border-radius: 4px; background: #2a2e35; }
  .enemy .name { grid-area: name; }
  .enemy .remove { grid-area: remove; padding: 0.2rem 0.6rem; }
  #clear-enemies { margin-top: 0.5rem; }
  #hero-search { width: 100%; font: inherit; color: inherit; background: #121417; border: 1px solid #3a3f47; border-radius: 6px; padding: 0.5rem 0.6rem; }
  #hero-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(64px, 1fr)); gap: 0.375rem; margin-top: 0.5rem; }
  .tile { display: flex; flex-direction: column; align-items: center; gap: 0.2rem; padding: 0.25rem; font-size: 0.75rem; line-height: 1.2; min-width: 0; }
  .tile img { width: 100%; aspect-ratio: 16 / 9; object-fit: cover; border-radius: 4px; background: #121417; }
  #setup-error { margin: 0 0 0.5rem; padding: 0.4rem 0.6rem; border-radius: 6px; background: #8a2a2a; }
  .qr svg { width: 240px; height: 240px; display: block; }
  .url { font-family: ui-monospace, monospace; font-size: 0.875rem; }
  @media (max-width: 899px) {
    #setup:not(.needed) { display: none; }
  }
  @media (min-width: 900px) {
    main { display: grid; grid-template-columns: 1fr 1fr; grid-template-rows: auto auto 1fr; gap: 0 1rem; align-items: start; }
    #connect { display: block; grid-row: 1 / span 3; grid-column: 2; }
  }
</style>
</head>
<body>
<header>
  <h1>dota2-helper</h1>
  <span id="badge">Waiting for Dota 2</span>
</header>
<main>
  <section>
    <h2>Live</h2>
    <dl id="live"></dl>
  </section>
  <section id="match-setup">
    <h2>Match setup</h2>
    <p id="setup-error" role="alert" hidden></p>
    <h3>Your position</h3>
    <div id="my-position" class="positions"></div>
    <h3 id="enemies-title">Enemies (0/5)</h3>
    <ol id="enemies"></ol>
    <button id="clear-enemies" type="button" hidden>Clear enemies</button>
    <p id="heroes-unavailable" hidden>Hero list unavailable. Restart the app when you are online.</p>
    <div id="add-enemy" hidden>
      <h3>Add enemy</h3>
      <input id="hero-search" type="search" autocomplete="off" placeholder="Search heroes" aria-label="Search heroes">
      <div id="hero-grid"></div>
    </div>
  </section>
  <section id="connect">
    <h2>Connect your phone</h2>
    ${connectPanel(phone)}
  </section>
  <section id="setup" data-ready="${setupReady}">
    <h2>Setup</h2>
    <ul>${setupLines.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>
  </section>
</main>
<script>
const CONNECTED_WITHIN_MS = 40000;
const ERROR_MS = 4000;
const MAX_ENEMIES = 5;
const POSITIONS = [1, 2, 3, 4, 5];
const MY_POSITION_LABELS = ['1 Carry', '2 Mid', '3 Offlane', '4 Soft support', '5 Hard support'];
const badge = document.getElementById('badge');
const live = document.getElementById('live');
const setup = document.getElementById('setup');
const setupError = document.getElementById('setup-error');
const myPosition = document.getElementById('my-position');
const enemiesTitle = document.getElementById('enemies-title');
const enemyList = document.getElementById('enemies');
const clearEnemies = document.getElementById('clear-enemies');
const heroesUnavailable = document.getElementById('heroes-unavailable');
const addEnemy = document.getElementById('add-enemy');
const search = document.getElementById('hero-search');
const heroGrid = document.getElementById('hero-grid');

let latest;
let heroes;
let heroesById = new Map();
let heroTiles = [];
let heroesRequested = false;
let renderedSetupKey;
let errorTimer;

function setBadge(status, text) {
  badge.dataset.status = status;
  badge.textContent = text;
}

function clock(seconds) {
  if (seconds === undefined) return undefined;
  const abs = Math.abs(seconds);
  return (seconds < 0 ? '-' : '') + Math.floor(abs / 60) + ':' + String(Math.floor(abs % 60)).padStart(2, '0');
}

function showError(text) {
  setupError.textContent = text;
  setupError.hidden = false;
  clearTimeout(errorTimer);
  errorTimer = setTimeout(() => { setupError.hidden = true; }, ERROR_MS);
}

async function sendAction(action) {
  try {
    const response = await fetch('/setup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(action) });
    if (response.ok) return;
    const body = await response.json().catch(() => ({}));
    showError(body.error ?? 'The app refused that change.');
  } catch {
    showError('Could not reach the app.');
  }
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function positionButtons(selected, labels, describe, onPick) {
  return POSITIONS.map((position, i) => {
    const button = element('button', '', labels[i]);
    button.type = 'button';
    button.setAttribute('aria-pressed', String(position === selected));
    if (describe) button.setAttribute('aria-label', describe(position));
    button.onclick = () => onPick(position === selected ? null : position);
    return button;
  });
}

function portrait(hero) {
  if (!hero) return element('span', 'portrait');
  const img = element('img', 'portrait');
  img.src = hero.image;
  img.alt = '';
  return img;
}

function enemyRow(pick) {
  const hero = heroesById.get(pick.heroId);
  const name = hero ? hero.displayName : 'Hero ' + pick.heroId;
  const row = element('li', 'enemy');
  const positions = element('div', 'positions compact');
  positions.append(...positionButtons(pick.position, POSITIONS.map(String), (position) => name + ' position ' + position,
    (position) => sendAction({ kind: 'set-enemy-position', heroId: pick.heroId, position })));
  const remove = element('button', 'remove', '\u00d7');
  remove.type = 'button';
  remove.setAttribute('aria-label', 'Remove ' + name);
  remove.onclick = () => sendAction({ kind: 'remove-enemy', heroId: pick.heroId });
  row.append(portrait(hero), element('span', 'name', name), remove, positions);
  return row;
}

function filterHeroes() {
  if (!latest) return;
  const query = search.value.trim().toLowerCase();
  const taken = new Set(latest.setup.enemies.map((pick) => pick.heroId));
  const myHeroId = latest.match.snapshot?.hero?.id;
  for (const { hero, tile, terms } of heroTiles) {
    tile.hidden = taken.has(hero.id) || hero.id === myHeroId || !terms.some((term) => term.includes(query));
  }
}

function buildHeroGrid() {
  heroTiles = heroes.map((hero) => {
    const tile = element('button', 'tile');
    tile.type = 'button';
    const img = element('img');
    img.src = hero.image;
    img.alt = '';
    img.loading = 'lazy';
    tile.append(img, element('span', '', hero.displayName));
    tile.onclick = () => {
      search.value = '';
      search.focus();
      filterHeroes();
      sendAction({ kind: 'add-enemy', heroId: hero.id });
    };
    return { hero, tile, terms: [hero.displayName, ...hero.aliases].map((term) => term.toLowerCase()) };
  });
  heroGrid.replaceChildren(...heroTiles.map(({ tile }) => tile));
}

function renderSetup({ match, setup: matchSetup }) {
  const key = JSON.stringify([matchSetup, match.snapshot?.hero?.id]);
  if (key === renderedSetupKey) return;
  renderedSetupKey = key;
  const count = matchSetup.enemies.length;
  myPosition.replaceChildren(...positionButtons(matchSetup.myPosition, MY_POSITION_LABELS, undefined,
    (position) => sendAction({ kind: 'set-my-position', position })));
  enemiesTitle.textContent = 'Enemies (' + count + '/' + MAX_ENEMIES + ')';
  enemyList.replaceChildren(...matchSetup.enemies.map(enemyRow));
  clearEnemies.hidden = count === 0;
  const unavailable = heroes !== undefined && heroes.length === 0;
  heroesUnavailable.hidden = !unavailable;
  addEnemy.hidden = heroes === undefined || unavailable || count >= MAX_ENEMIES;
  filterHeroes();
}

async function loadHeroList() {
  try {
    const response = await fetch('/heroes.json');
    if (!response.ok) throw new Error('status ' + response.status);
    heroes = await response.json();
  } catch {
    heroesRequested = false;
    return;
  }
  heroesById = new Map(heroes.map((hero) => [hero.id, hero]));
  buildHeroGrid();
  renderedSetupKey = undefined;
  renderSetup(latest);
}

clearEnemies.onclick = () => sendAction({ kind: 'clear-enemies' });
search.oninput = filterHeroes;
search.onkeydown = (event) => {
  if (event.key !== 'Enter') return;
  heroTiles.find(({ tile }) => !tile.hidden)?.tile.click();
};

function render(state) {
  const { match, serverTime } = state;
  latest = state;
  const recent = match.lastPostAt !== undefined && serverTime - match.lastPostAt < CONNECTED_WITHIN_MS;
  if (recent) setBadge('connected', 'Connected to Dota 2');
  else setBadge('waiting', 'Waiting for Dota 2');
  setup.classList.toggle('needed', !recent && setup.dataset.ready !== 'true');
  const s = match.snapshot ?? {};
  const rows = [
    ['Phase', match.phase.replaceAll('-', ' ')],
    ['Clock', clock(s.clockTime)],
    ['Hero', s.hero && s.hero.name + ', level ' + s.hero.level],
    ['Gold', s.gold],
    ['Score', s.score && s.score.kills + ' / ' + s.score.deaths + ' / ' + s.score.assists + ', ' + s.score.lastHits + ' last hits, ' + s.score.denies + ' denies'],
  ];
  live.replaceChildren(...rows.flatMap(([label, value]) => {
    const dt = document.createElement('dt');
    const dd = document.createElement('dd');
    dt.textContent = label;
    dd.textContent = value ?? '-';
    return [dt, dd];
  }));
  renderSetup(state);
  if (!heroesRequested) {
    heroesRequested = true;
    loadHeroList();
  }
}

const events = new EventSource('/events');
events.onmessage = (event) => render(JSON.parse(event.data));
events.onerror = () => setBadge('lost', 'Lost connection to the app');
</script>
</body>
</html>
`;
}
