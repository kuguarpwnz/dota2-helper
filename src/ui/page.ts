import { ITEM_IMAGE_BASE } from '../data/items.ts';

export const PAGE_CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src data: https://cdn.steamstatic.com";

export type PageContent = {
  phone: { url: string; qrSvg: string } | undefined;
};

const GEAR_TEETH = Array.from({ length: 8 }, (_, index) => `<rect x="-1.75" y="-11" width="3.5" height="4.5" rx="0.75" transform="rotate(${index * 45})"/>`).join('');
const GEAR_ICON = `<svg viewBox="-12 -12 24 24" width="20" height="20" aria-hidden="true" fill="currentColor">${GEAR_TEETH}<circle r="6.25" fill="none" stroke="currentColor" stroke-width="3.5"/></svg>`;
const CLOSE_BUTTON = '<button class="close-settings" type="button" aria-label="Close settings">&times;</button>';
const SETTINGS_SECTIONS = [
  { id: 'stratz', title: 'STRATZ token' },
  { id: 'phone', title: 'Connect your phone' },
];

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

function connectPanel(phone: PageContent['phone']): string {
  if (phone === undefined) {
    return '<p>No network address found, so only this PC can open the app.</p>';
  }
  return `<p>Scan this code with your phone. It must be on the same Wi-Fi as this PC.</p>
<div class="qr">${phone.qrSvg}</div>
<p class="url"><a href="${escapeHtml(phone.url)}">${escapeHtml(phone.url)}</a></p>
<p>On Android, Chrome may ask to connect to nearby devices. Tap Continue, then Allow, then reload the page.</p>`;
}

function settingsDialog(phone: PageContent['phone']): string {
  const extra: Record<string, string> = { phone: connectPanel(phone) };
  return `<dialog id="settings" aria-labelledby="settings-title" data-view="list">
  <div class="settings">
    <nav class="settings-nav" aria-label="Settings sections">
      <div class="settings-head"><h2 id="settings-title">Settings</h2>${CLOSE_BUTTON}</div>
      ${SETTINGS_SECTIONS.map(({ id, title }) => `<button class="settings-link" type="button" data-section="${id}">${title}</button>`).join('')}
    </nav>
    <div class="settings-content">
      ${SETTINGS_SECTIONS.map(
        ({ id, title }) => `<section id="${id}" class="settings-section" aria-labelledby="${id}-title" hidden>
        <div class="section-head"><button class="settings-back" type="button" aria-label="Back to settings">&lsaquo;</button><h3 id="${id}-title">${title}</h3>${CLOSE_BUTTON}</div>
        ${extra[id] ?? ''}
      </section>`,
      ).join('')}
    </div>
  </div>
</dialog>`;
}

export function renderPage({ phone }: PageContent): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<title>Dota 2 Helper</title>
<style>
  * { box-sizing: border-box; }
  body { font: 16px/1.4 system-ui, sans-serif; margin: 0; padding: 1rem; background: #121417; color: #e6e6e6; overflow-wrap: anywhere; }
  header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.5rem; }
  h1 { font-size: 1.25rem; margin: 0; }
  h2 { font-size: 1rem; margin: 0 0 0.5rem; color: #9aa4b1; }
  section { background: #1c1f24; border-radius: 8px; padding: 0.75rem 1rem; margin-top: 1rem; }
  .header-end { display: flex; align-items: center; gap: 0.5rem; }
  #open-settings { display: inline-flex; padding: 0.3rem; }
  #settings { width: min(44rem, calc(100% - 2rem)); max-height: min(36rem, calc(100% - 2rem)); padding: 0; color: inherit; background: #1c1f24; border: 1px solid #3a3f47; border-radius: 8px; }
  #settings::backdrop { background: rgb(0 0 0 / 0.6); }
  .settings { display: grid; grid-template-columns: 11rem minmax(0, 1fr); min-height: 20rem; }
  .settings-nav { display: flex; flex-direction: column; gap: 0.25rem; padding: 0.75rem 0.5rem; background: #16181c; }
  .settings-head, .section-head { display: flex; align-items: center; gap: 0.5rem; }
  .section-head { margin-bottom: 0.5rem; }
  .settings-head { justify-content: space-between; padding: 0 0.5rem 0.5rem; }
  .settings-head h2 { margin: 0; font-size: 0.875rem; }
  .settings-link { text-align: left; background: none; border-color: transparent; }
  .settings-link[aria-current="true"] { background: #2a2e35; }
  .settings-content { padding: 0.75rem 1rem 1rem; overflow-y: auto; }
  .settings-section { margin: 0; padding: 0; background: none; }
  .section-head h3 { flex: 1; margin: 0; font-size: 1.125rem; font-weight: 600; color: inherit; }
  .settings-head .close-settings, .settings-back { display: none; }
  .close-settings, .settings-back { padding: 0.1rem 0.5rem; font-size: 1.25rem; line-height: 1; }
  @media (max-width: 639px) {
    #settings { width: 100%; height: 100%; max-width: none; max-height: none; margin: 0; border: 0; border-radius: 0; }
    .settings { grid-template-columns: 1fr; height: 100%; }
    .settings-nav { background: none; }
    .settings-head h2 { font-size: 1.125rem; color: inherit; }
    .settings-link { display: flex; justify-content: space-between; border-color: #3a3f47; }
    .settings-link::after { content: "›"; color: #9aa4b1; }
    #settings[data-view="list"] .settings-content, #settings[data-view="section"] .settings-nav { display: none; }
    .settings-head .close-settings, .settings-back { display: inline-flex; }
  }
  #add-enemy {
    width: min(28rem, calc(100% - 2rem)); height: min(32rem, calc(100% - 2rem)); padding: 0.75rem 1rem 1rem;
    color: inherit; background: #1c1f24; border: 1px solid #3a3f47; border-radius: 8px;
  }
  #add-enemy[open] { display: flex; flex-direction: column; gap: 0.5rem; }
  #add-enemy::backdrop { background: rgb(0 0 0 / 0.6); }
  .add-enemy-head { display: flex; align-items: center; justify-content: space-between; }
  .add-enemy-head h2 { margin: 0; }
  .close-add-enemy { padding: 0.1rem 0.5rem; font-size: 1.25rem; line-height: 1; }
  #hero-grid { flex: 1; min-height: 0; overflow-y: auto; }
  .enemies-actions { display: flex; gap: 0.5rem; }
  @media (max-width: 639px) {
    #add-enemy { width: 100%; height: 100%; max-width: none; max-height: none; margin: 0; border: 0; border-radius: 0; }
  }
  #badge { font-size: 0.875rem; padding: 0.25rem 0.6rem; border-radius: 999px; background: #3a3f47; }
  #badge[data-status="connected"] { background: #1f6f3f; }
  #badge[data-status="lost"] { background: #8a2a2a; }
  ul { margin: 0; padding-left: 1.25rem; }
  dl { display: grid; grid-template-columns: auto 1fr; gap: 0.25rem 1rem; margin: 0; }
  dt { color: #9aa4b1; }
  dd { margin: 0; }
  .hero-line { display: flex; align-items: center; gap: 0.6rem; margin-bottom: 0.75rem; }
  .hero-line img { width: 64px; height: 36px; object-fit: cover; border-radius: 4px; background: #2a2e35; flex: none; }
  .hero-text { min-width: 0; flex: 1; }
  .hero-name { font-weight: 600; }
  .muted { color: #9aa4b1; }
  .dead { flex: none; font-size: 0.8125rem; font-weight: 600; padding: 0.15rem 0.5rem; border-radius: 999px; background: #8a2a2a; }
  .stats { display: grid; grid-template-columns: 1fr 1fr; gap: 0.375rem; margin-bottom: 0.75rem; }
  .stat { background: #121417; border-radius: 6px; padding: 0.35rem 0.6rem; }
  .stat span { display: block; }
  .stat .label { font-size: 0.75rem; color: #9aa4b1; }
  .stat .value { font-size: 1.125rem; font-weight: 600; font-variant-numeric: tabular-nums; }
  .items { margin-top: 0.75rem; }
  .item-row { display: flex; align-items: flex-start; gap: 0.75rem; }
  .inventory { display: grid; grid-template-columns: repeat(3, 60px); gap: 4px; }
  .slot { width: 60px; height: 44px; border-radius: 4px; background: #121417; border: 1px solid #2a2e35; overflow: hidden; }
  .slot img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .extras { display: flex; flex-direction: column; align-items: center; gap: 6px; }
  .slot.neutral { width: 44px; border-radius: 50%; }
  .aghs { display: flex; gap: 4px; }
  .aghs img { width: 30px; height: 22px; object-fit: cover; border-radius: 3px; opacity: 0.4; filter: grayscale(1); }
  .aghs img.owned { opacity: 1; filter: none; }
  .small-slots { display: flex; gap: 4px; margin-top: 4px; }
  .small-slots .slot { width: 42px; height: 31px; }
  #backpack .slot { opacity: 0.55; }
  body.onboarding-active { display: flex; flex-direction: column; min-height: 100vh; }
  body.onboarding-active main { flex: 1; display: flex; align-items: center; justify-content: center; padding: 1rem 0; }
  #onboarding { max-width: 34rem; width: 100%; margin: 0 auto; padding: 2rem 2.5rem; border: 1px solid #2a2e35; border-top: 3px solid #2e9a59; border-radius: 10px; box-shadow: 0 10px 30px rgba(0, 0, 0, 0.35); }
  #onboarding .onb-steps { margin: 0.5rem 0; padding-left: 1.25rem; }
  .onb-note { margin: 0.5rem 0 0; font-size: 0.875rem; }
  #onboarding button { margin-top: 0.5rem; margin-right: 0.5rem; }
  #onboarding > div > h2 { margin-top: 0; font-size: 1.25rem; text-align: center; }
  #build-list { list-style: none; margin: 0; padding: 0; }
  .build-item { display: grid; grid-template-columns: 60px minmax(0, 1fr); gap: 0 0.6rem; align-items: center; padding: 0.4rem 0; border-top: 1px solid #2a2e35; }
  .build-item:first-child { border-top: 0; }
  .build-item img { grid-row: span 3; width: 60px; height: 44px; object-fit: cover; border-radius: 4px; background: #121417; }
  .build-item .name { font-weight: 600; }
  .build-item.long-shot .name { font-weight: 400; color: #9aa4b1; }
  .build-item .gold { font-size: 0.875rem; }
  .build-item .gold.ready { color: #5fd38d; }
  .build-note { margin: 0.5rem 0 0; font-size: 0.8125rem; }
  [hidden] { display: none !important; }
  h3 { font-size: 0.875rem; margin: 0.75rem 0 0.375rem; color: #9aa4b1; font-weight: 600; }
  button { font: inherit; color: inherit; background: #2a2e35; border: 1px solid #3a3f47; border-radius: 6px; padding: 0.4rem 0.6rem; cursor: pointer; }
  button[aria-pressed="true"] { border-color: #e6e6e6; box-shadow: 0 0 0 1px #e6e6e6; }
  button:disabled { opacity: 0.45; cursor: not-allowed; }
  .positions { display: flex; flex-wrap: wrap; gap: 0.375rem; }
  .data-source-row { display: flex; align-items: center; gap: 0.5rem; margin-bottom: 0.75rem; }
  .positions.compact { grid-area: positions; }
  .positions.compact button { min-width: 2.25rem; padding: 0.3rem 0; }
  #enemies { list-style: none; margin: 0; padding: 0; }
  .enemy { display: grid; grid-template-columns: 40px minmax(0, 1fr) auto; grid-template-areas: "portrait name remove" "portrait positions positions"; gap: 0.25rem 0.5rem; align-items: center; padding: 0.5rem 0; border-top: 1px solid #2a2e35; }
  .portrait { grid-area: portrait; width: 40px; height: 40px; object-fit: cover; border-radius: 4px; background: #2a2e35; }
  .enemy .name { grid-area: name; }
  .enemy .remove { grid-area: remove; padding: 0.2rem 0.6rem; }
  #clear-enemies { margin-top: 0.5rem; }
  a { color: #7fb4ff; }
  #hero-search, .stratz-input { width: 100%; font: inherit; color: inherit; background: #121417; border: 1px solid #3a3f47; border-radius: 6px; padding: 0.5rem 0.6rem; }
  #hero-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(64px, 1fr)); align-content: start; gap: 0.375rem; margin-top: 0.5rem; }
  .tile { display: flex; flex-direction: column; align-items: center; gap: 0.2rem; padding: 0.25rem; font-size: 0.75rem; line-height: 1.2; min-width: 0; }
  .tile img { width: 100%; aspect-ratio: 16 / 9; object-fit: cover; border-radius: 4px; background: #121417; }
  .stratz-steps { margin: 0.5rem 0; padding-left: 1.25rem; }
  .stratz-form { display: flex; flex-wrap: wrap; gap: 0.5rem; }
  .stratz-input { flex: 1; width: auto; min-width: 12rem; }
  .stratz-status { margin: 0; }
  #setup-error, .stratz-error { margin: 0 0 0.5rem; padding: 0.4rem 0.6rem; border-radius: 6px; background: #8a2a2a; }
  .qr svg { width: 240px; height: 240px; display: block; }
  .url { font-family: ui-monospace, monospace; font-size: 0.875rem; }
  @media (min-width: 900px) {
    main { display: grid; grid-template-columns: 1fr 1fr; grid-template-rows: auto auto 1fr; gap: 0 1rem; align-items: start; }
    #match-setup { grid-row: 1 / span 3; grid-column: 2; }
  }
</style>
</head>
<body>
<header>
  <h1>Dota 2 Helper</h1>
  <div class="header-end"><span id="badge">Waiting for Dota 2</span><button id="open-settings" type="button" aria-label="Settings" title="Settings">${GEAR_ICON}</button></div>
</header>
<main>
  <section id="onboarding" hidden>
    <div id="onb-find-dota" hidden>
      <h2>Find Dota 2</h2>
      <dl class="onb-status"></dl>
      <ol class="onb-steps" hidden></ol>
      <button class="onb-recheck" type="button">Check again</button>
    </div>
    <div id="onb-launch-option" hidden>
      <h2>Add the launch option</h2>
      <dl class="onb-status"></dl>
      <ol class="onb-steps" hidden></ol>
      <p class="onb-note muted" hidden></p>
      <button class="onb-recheck" type="button">Check again</button>
      <button class="onb-skip" type="button">Continue anyway</button>
    </div>
    <div id="onb-stratz" hidden>
      <h2>Add your STRATZ token</h2>
      <p class="muted">Optional. Without it, the app uses OpenDota stats instead.</p>
      <div class="onb-stratz-form"></div>
      <button class="onb-skip" type="button">Skip for now</button>
    </div>
    <div id="onb-phone" hidden>
      <h2>Connect your phone</h2>
      ${connectPanel(phone)}
      <button class="onb-skip" type="button">Skip, use this PC only</button>
    </div>
  </section>
  <section id="build" class="app-section">
    <h2>Suggestions</h2>
    <div id="algorithm-tabs" class="positions" aria-label="Suggestion algorithm"></div>
    <div id="shown-count-row" class="data-source-row">
      <span class="muted">Show</span>
      <button id="shown-count-minus" type="button" aria-label="Show fewer">&minus;</button>
      <span id="shown-count-value"></span>
      <button id="shown-count-plus" type="button" aria-label="Show more">&plus;</button>
    </div>
    <p id="build-empty" class="muted" hidden></p>
    <div id="data-source-row" class="data-source-row">
      <span class="muted">Data source</span>
      <div id="data-source" class="positions"></div>
    </div>
    <ol id="build-list"></ol>
    <p id="build-source" class="build-note muted" hidden></p>
  </section>
  <section class="app-section">
    <h2>Live</h2>
    <div id="hero-line" class="hero-line" hidden>
      <img id="hero-portrait" alt="" hidden>
      <div class="hero-text"><span id="hero-name" class="hero-name"></span> <span id="hero-level" class="muted"></span></div>
      <span id="dead" class="dead" hidden></span>
    </div>
    <div class="stats">
      <div class="stat"><span class="label">Clock</span><span id="stat-clock" class="value">-</span></div>
      <div class="stat"><span class="label">Gold</span><span id="stat-gold" class="value">-</span></div>
      <div class="stat"><span class="label">Net worth</span><span id="stat-net-worth" class="value">-</span></div>
      <div class="stat"><span class="label">GPM</span><span id="stat-gpm" class="value">-</span></div>
    </div>
    <dl id="live"></dl>
    <div id="items" class="items" hidden>
      <div class="item-row">
        <div id="inventory" class="inventory"></div>
        <div class="extras">
          <div id="neutral" class="slot neutral"></div>
          <div class="aghs"><img id="scepter" alt=""><img id="shard" alt=""></div>
        </div>
      </div>
      <div id="backpack" class="small-slots"></div>
      <div id="stash-row" hidden>
        <h3>Stash</h3>
        <div id="stash" class="small-slots"></div>
      </div>
    </div>
  </section>
  <section id="match-setup" class="app-section">
    <h2>Match setup</h2>
    <p id="setup-error" role="alert" hidden></p>
    <h3>Your position</h3>
    <div id="my-position" class="positions"></div>
    <h3 id="enemies-title">Enemies (0/5)</h3>
    <ol id="enemies"></ol>
    <div class="enemies-actions">
      <button id="open-add-enemy" type="button" hidden>Add enemy</button>
      <button id="clear-enemies" type="button" hidden>Clear enemies</button>
    </div>
    <p id="heroes-unavailable" hidden>Hero list unavailable. Restart the app when you are online.</p>
  </section>
</main>
${settingsDialog(phone)}
<dialog id="add-enemy" aria-labelledby="add-enemy-title">
  <div class="add-enemy-head">
    <h2 id="add-enemy-title">Add enemy</h2>
    <button class="close-add-enemy" type="button" aria-label="Close">&times;</button>
  </div>
  <input id="hero-search" type="search" autocomplete="off" placeholder="Search heroes" aria-label="Search heroes">
  <div id="hero-grid"></div>
</dialog>
<script>
const CONNECTED_WITHIN_MS = 40000;
const ERROR_MS = 4000;
const MAX_ENEMIES = 5;
const POSITIONS = [1, 2, 3, 4, 5];
const MIN_SHOWN_COUNT = 1;
const MAX_SHOWN_COUNT = 10;
const MY_POSITION_LABELS = ['1 Carry', '2 Mid', '3 Offlane', '4 Soft support', '5 Hard support'];
const ITEM_IMAGE_BASE = ${JSON.stringify(ITEM_IMAGE_BASE)};
const badge = document.getElementById('badge');
const openSettings = document.getElementById('open-settings');
const live = document.getElementById('live');
const heroLine = document.getElementById('hero-line');
const heroPortrait = document.getElementById('hero-portrait');
const heroName = document.getElementById('hero-name');
const heroLevel = document.getElementById('hero-level');
const deadTag = document.getElementById('dead');
const stats = {
  clock: document.getElementById('stat-clock'),
  gold: document.getElementById('stat-gold'),
  netWorth: document.getElementById('stat-net-worth'),
  gpm: document.getElementById('stat-gpm'),
};
const itemsBlock = document.getElementById('items');
const neutralSlot = document.getElementById('neutral');
const scepter = document.getElementById('scepter');
const shard = document.getElementById('shard');
const stashRow = document.getElementById('stash-row');
const appSections = document.querySelectorAll('.app-section');
const setupError = document.getElementById('setup-error');
const myPosition = document.getElementById('my-position');
const enemiesTitle = document.getElementById('enemies-title');
const enemyList = document.getElementById('enemies');
const clearEnemies = document.getElementById('clear-enemies');
const heroesUnavailable = document.getElementById('heroes-unavailable');
const addEnemyDialog = document.getElementById('add-enemy');
const openAddEnemy = document.getElementById('open-add-enemy');
const search = document.getElementById('hero-search');
const heroGrid = document.getElementById('hero-grid');
const stratzSection = document.getElementById('stratz');
const buildEmpty = document.getElementById('build-empty');
const dataSourcePicker = document.getElementById('data-source');
const buildList = document.getElementById('build-list');
const buildSource = document.getElementById('build-source');
const algorithmTabs = document.getElementById('algorithm-tabs');
const shownCountMinus = document.getElementById('shown-count-minus');
const shownCountValue = document.getElementById('shown-count-value');
const shownCountPlus = document.getElementById('shown-count-plus');

let latest;
let heroes;
let heroesById = new Map();
let heroTiles = [];
let heroesRequested = false;
let itemsByName = new Map();
let itemsRequested = false;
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

function number(value) {
  return value === undefined ? undefined : value.toLocaleString('en-US');
}

function setSrc(img, src) {
  if (img.getAttribute('src') !== src) img.src = src;
}

function itemInfo(name) {
  return itemsByName.get(name) ?? {
    displayName: name.replaceAll('_', ' '),
    image: ITEM_IMAGE_BASE + (name.startsWith('recipe_') ? 'recipe' : name) + '.png',
  };
}

function slots(id, count) {
  const nodes = Array.from({ length: count }, () => element('div', 'slot'));
  document.getElementById(id).replaceChildren(...nodes);
  return nodes;
}

const inventorySlots = slots('inventory', 6);
const backpackSlots = slots('backpack', 3);
const stashSlots = slots('stash', 6);

function setIcon(img, name, label) {
  const info = itemInfo(name);
  setSrc(img, info.image);
  img.alt = label ?? info.displayName;
  img.title = label ?? info.displayName;
}

function setSlot(slot, name) {
  if (name === null) {
    slot.replaceChildren();
    return;
  }
  const img = slot.firstElementChild ?? slot.appendChild(element('img'));
  setIcon(img, name);
}

function setAghanim(img, name, owned) {
  img.classList.toggle('owned', owned === true);
  setIcon(img, name, itemInfo(name).displayName + (owned === true ? ': owned' : ': not owned'));
}

function renderHero(hero) {
  heroLine.hidden = !hero;
  if (!hero) return;
  const known = heroesById.get(hero.id);
  heroPortrait.hidden = !known;
  if (known) setSrc(heroPortrait, known.image);
  heroName.textContent = known ? known.displayName : hero.name.replaceAll('_', ' ');
  heroLevel.textContent = 'level ' + hero.level;
  deadTag.hidden = hero.alive;
  deadTag.textContent = hero.respawnSeconds > 0 ? 'Dead, ' + hero.respawnSeconds + ' s' : 'Dead';
}

function renderItems(items, hero) {
  itemsBlock.hidden = !items;
  if (!items) return;
  items.inventory.forEach((name, i) => setSlot(inventorySlots[i], name));
  items.backpack.forEach((name, i) => setSlot(backpackSlots[i], name));
  items.stash.forEach((name, i) => setSlot(stashSlots[i], name));
  stashRow.hidden = items.stash.every((name) => name === null);
  setSlot(neutralSlot, items.neutral);
  setAghanim(scepter, 'ultimate_scepter', hero?.hasScepter);
  setAghanim(shard, 'aghanims_shard', hero?.hasShard);
}

function buyback(hero) {
  if (hero?.buybackCost === undefined) return undefined;
  const cost = number(hero.buybackCost) + ' gold';
  if (hero.buybackCooldown === undefined) return cost;
  return cost + (hero.buybackCooldown > 0 ? ', cooldown ' + clock(hero.buybackCooldown) : ', ready');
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

const ALGORITHMS = ['build-order', 'stats-and-counters'];
const ALGORITHM_LABELS = ['Next items', 'Counter items'];

function algorithmButtons(selected) {
  return ALGORITHMS.map((algorithm, i) => {
    const button = element('button', '', ALGORITHM_LABELS[i]);
    button.type = 'button';
    button.setAttribute('aria-pressed', String(algorithm === selected));
    button.onclick = () => sendAction({ kind: 'set-algorithm', algorithm });
    return button;
  });
}

const DATA_SOURCES = ['stratz', 'opendota'];
const DATA_SOURCE_LABELS = ['STRATZ', 'OpenDota'];

// Unlike a position, there is no "off" state here, so a pick always stays picked, never toggles back to null.
function dataSourceButtons(selected, stratzSaved) {
  return DATA_SOURCES.map((source, i) => {
    const button = element('button', '', DATA_SOURCE_LABELS[i]);
    button.type = 'button';
    const disabled = source === 'stratz' && !stratzSaved;
    button.disabled = disabled;
    if (disabled) button.title = 'Add a STRATZ token in Settings to use this.';
    button.setAttribute('aria-pressed', String(source === selected));
    button.onclick = () => sendAction({ kind: 'set-data-source', dataSource: source });
    return button;
  });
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
  const remove = element('button', 'remove', '×');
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
  const canAddMore = heroes !== undefined && !unavailable && count < MAX_ENEMIES;
  openAddEnemy.hidden = !canAddMore;
  if (!canAddMore && addEnemyDialog.open) addEnemyDialog.close();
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
  render(latest);
}

async function loadItemList() {
  try {
    const response = await fetch('/items.json');
    if (!response.ok) throw new Error('status ' + response.status);
    itemsByName = new Map((await response.json()).map((item) => [item.name, item]));
  } catch {
    itemsRequested = false;
    return;
  }
  render(latest);
}

function link(href, text) {
  const anchor = element('a', '', text);
  anchor.href = href;
  anchor.target = '_blank';
  anchor.rel = 'noopener';
  return anchor;
}

function goldLine(step) {
  if (step.buyNow === true) return 'Buy now, ' + number(step.goldNeeded) + ' gold';
  if (step.buyNow === undefined) return number(step.goldNeeded) + ' gold';
  const missing = number(step.goldShort) + ' gold to go';
  if (step.affordablePart === undefined) return missing;
  return missing + '. You can buy ' + itemInfo(step.affordablePart).displayName + ' now';
}

// A build-order step's share is a purchase percentage; a counter step's (step.counters.length > 0)
// is a summed, unbounded score, so it gets a "counters X" reason instead of a bogus percentage.
function suggestionReason(step) {
  if (step.counters?.length > 0) {
    const names = step.counters.map((heroId) => heroesById.get(heroId)?.displayName ?? 'Hero ' + heroId);
    return 'Counters ' + names.join(', ');
  }
  const when = step.minute === undefined ? '' : ', usually at minute ' + step.minute;
  return 'In ' + Math.round(step.share * 100) + '% of games' + when;
}

function buildRow(step) {
  const row = element('li', 'build-item' + (step.confident ? '' : ' long-shot'));
  const icon = element('img');
  setIcon(icon, step.item);
  const gold = element('span', 'gold' + (step.buyNow === true ? ' ready' : ''), goldLine(step));
  row.append(icon, element('span', 'name', itemInfo(step.item).displayName), element('span', 'muted', suggestionReason(step)), gold);
  return row;
}

// The source string names exactly one provider, such as "STRATZ item purchases, ..." or "OpenDota item timings".
const isStratzSource = (source) => source.startsWith('STRATZ');

// Credit only that one provider: showing both would claim the build mixed them, and it never does.
function creditSource(source) {
  return isStratzSource(source) ? ['https://stratz.com', 'STRATZ'] : ['https://www.opendota.com', 'OpenDota'];
}

let renderedAlgorithm;

function renderAlgorithmTabs(selected) {
  if (selected === renderedAlgorithm) return;
  renderedAlgorithm = selected;
  algorithmTabs.replaceChildren(...algorithmButtons(selected));
}

function renderShownCount(setup) {
  const count = shownCountOf(setup);
  shownCountValue.textContent = String(count);
  shownCountMinus.disabled = count <= MIN_SHOWN_COUNT;
  shownCountPlus.disabled = count >= MAX_SHOWN_COUNT;
}

let renderedDataSourceKey;

// "auto" is never shown as a pick of its own: the picker always shows the provider actually in effect,
// so there is no third, ambiguous state to look at, only STRATZ or OpenDota, one of them already selected.
// STRATZ stays visible even without a saved token, just disabled, so there is something to find, not nothing.
function renderDataSourcePicker(dataSource, stratzSaved, build) {
  const effective = dataSource !== 'auto' ? dataSource : build && isStratzSource(build.source) ? 'stratz' : 'opendota';
  const key = effective + ':' + stratzSaved;
  if (key === renderedDataSourceKey) return;
  renderedDataSourceKey = key;
  dataSourcePicker.replaceChildren(...dataSourceButtons(effective, stratzSaved));
}

function buildSourceLine(source) {
  const [href, text] = creditSource(source);
  return ['Suggestions from ', link(href, text), source.slice(text.length), '.'];
}

function renderBuild(build, snapshot) {
  const empty = !snapshot?.hero
    ? 'Pick a hero in Dota 2 to see what to buy next.'
    : !build
      ? 'Loading item stats for your hero.'
      : build.suggestions.length === 0
        ? 'You already own every suggested item.'
        : undefined;
  buildEmpty.hidden = empty === undefined;
  buildEmpty.textContent = empty ?? '';
  buildList.replaceChildren(...(build?.suggestions ?? []).map(buildRow));
  buildSource.hidden = !build;
  buildSource.replaceChildren(...(build ? buildSourceLine(build.source) : []));
}

function buildStratz(container) {
  const status = element('p');
  status.className = 'stratz-status';
  const error = element('p');
  error.className = 'stratz-error';
  error.setAttribute('role', 'alert');
  error.hidden = true;
  const openApi = element('li', '', 'Open the ');
  openApi.append(link('https://stratz.com/api', 'API page'), ' and copy your token.');
  const steps = element('ol', 'stratz-steps');
  const signIn = element('li', '', 'Sign in at ');
  signIn.append(link('https://stratz.com', 'stratz.com'), ' with Steam.');
  steps.append(signIn, openApi, element('li', '', 'Paste it below and press Save.'));
  const input = element('input', 'stratz-input');
  input.type = 'password';
  input.autocomplete = 'off';
  input.setAttribute('aria-label', 'STRATZ token');
  const save = element('button', '', 'Save');
  save.type = 'submit';
  const remove = element('button', '', 'Remove');
  remove.type = 'button';
  remove.hidden = true;
  const form = element('form', 'stratz-form');
  form.append(input, save, remove);
  container.append(status, error, steps, form);
  const view = { status, error, input, save, remove };
  form.onsubmit = (event) => {
    event.preventDefault();
    if (input.value.trim() === '') return showStratzError(view, 'Paste your token first.');
    sendStratz(view, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: input.value }) });
  };
  remove.onclick = () => sendStratz(view, { method: 'DELETE' });
  return view;
}

function stratzLine(stratz) {
  if (!stratz.saved) return 'No token yet. The app uses OpenDota stats.';
  if (stratz.check === 'works') {
    const time = new Date(stratz.checkedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return 'Token saved and works (checked ' + time + ').';
  }
  if (stratz.check === 'unreachable') return 'Token saved. STRATZ could not be reached to check it.';
  return 'Token saved.';
}

function renderStratz(view, stratz) {
  view.status.textContent = stratzLine(stratz);
  view.remove.hidden = !stratz.saved;
}

function showStratzError(view, text) {
  view.error.textContent = text;
  view.error.hidden = false;
}

async function sendStratz(view, init) {
  view.error.hidden = true;
  view.save.disabled = true;
  view.remove.disabled = true;
  if (init.method === 'POST') view.save.textContent = 'Checking…';
  try {
    const response = await fetch('/stratz-token', init);
    const body = await response.json().catch(() => ({}));
    if (response.ok) {
      view.input.value = '';
      renderStratz(view, body.stratz);
    } else {
      showStratzError(view, body.error ?? 'The app refused that change.');
    }
  } catch {
    showStratzError(view, 'Could not reach the app.');
  } finally {
    view.save.disabled = false;
    view.remove.disabled = false;
    view.save.textContent = 'Save';
  }
}

const stratzView = buildStratz(stratzSection);
const settings = document.getElementById('settings');
const settingsLinks = [...settings.querySelectorAll('.settings-link')];

function showSettingsSection(id) {
  for (const link of settingsLinks) link.setAttribute('aria-current', String(link.dataset.section === id));
  for (const section of settings.querySelectorAll('.settings-section')) section.hidden = section.id !== id;
}

openSettings.onclick = () => {
  settings.dataset.view = 'list';
  if (!settingsLinks.some((link) => link.getAttribute('aria-current') === 'true')) showSettingsSection(settingsLinks[0].dataset.section);
  settings.showModal();
};
for (const link of settingsLinks) {
  link.onclick = () => {
    showSettingsSection(link.dataset.section);
    settings.dataset.view = 'section';
  };
}
for (const button of settings.querySelectorAll('.settings-back')) button.onclick = () => (settings.dataset.view = 'list');
for (const button of settings.querySelectorAll('.close-settings')) button.onclick = () => settings.close();
settings.addEventListener('click', (event) => {
  if (event.target === settings) settings.close();
});

openAddEnemy.onclick = () => {
  search.value = '';
  filterHeroes();
  addEnemyDialog.showModal();
  search.focus();
};
for (const button of addEnemyDialog.querySelectorAll('.close-add-enemy')) button.onclick = () => addEnemyDialog.close();
addEnemyDialog.addEventListener('click', (event) => {
  if (event.target === addEnemyDialog) addEnemyDialog.close();
});

clearEnemies.onclick = () => sendAction({ kind: 'clear-enemies' });

// Each tab remembers its own count, independent of the other.
const shownCountKind = (algorithm) => (algorithm === 'stats-and-counters' ? 'set-counter-count' : 'set-build-count');
const shownCountOf = (setup) => (setup.algorithm === 'stats-and-counters' ? setup.counterCount : setup.buildCount);

shownCountMinus.onclick = () => {
  if (!latest) return;
  const count = shownCountOf(latest.setup);
  if (count > MIN_SHOWN_COUNT) sendAction({ kind: shownCountKind(latest.setup.algorithm), count: count - 1 });
};
shownCountPlus.onclick = () => {
  if (!latest) return;
  const count = shownCountOf(latest.setup);
  if (count < MAX_SHOWN_COUNT) sendAction({ kind: shownCountKind(latest.setup.algorithm), count: count + 1 });
};
search.oninput = filterHeroes;
search.onkeydown = (event) => {
  if (event.key !== 'Enter') return;
  heroTiles.find(({ tile }) => !tile.hidden)?.tile.click();
};

const onboardingSection = document.getElementById('onboarding');
const onbDivs = {
  'find-dota': document.getElementById('onb-find-dota'),
  'launch-option': document.getElementById('onb-launch-option'),
  stratz: document.getElementById('onb-stratz'),
  phone: document.getElementById('onb-phone'),
};

function sendOnboarding(action) {
  fetch('/onboarding', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(action) }).catch(() => {});
}

for (const [step, div] of Object.entries(onbDivs)) {
  const recheck = div.querySelector('.onb-recheck');
  if (recheck) recheck.onclick = () => sendOnboarding({ kind: 'recheck' });
  const skip = div.querySelector('.onb-skip');
  if (skip) skip.onclick = () => sendOnboarding({ kind: 'skip', step });
}

const onboardingStratzView = buildStratz(document.querySelector('#onb-stratz .onb-stratz-form'));

function renderOnboardingReport(div, report) {
  const dl = div.querySelector('.onb-status');
  dl.replaceChildren(...report.status.flatMap(([label, value]) => [element('dt', '', label), element('dd', '', value)]));
  const ol = div.querySelector('.onb-steps');
  ol.hidden = report.steps.length === 0;
  ol.replaceChildren(...report.steps.map((step) => element('li', '', step)));
  const note = div.querySelector('.onb-note');
  if (note) {
    note.hidden = report.note === undefined;
    note.textContent = report.note ?? '';
  }
}

function renderOnboarding(onboarding, stratz) {
  onboardingSection.hidden = !onboarding;
  document.body.classList.toggle('onboarding-active', !!onboarding);
  for (const section of appSections) section.hidden = !!onboarding;
  badge.hidden = !!onboarding;
  openSettings.hidden = !!onboarding;
  if (!onboarding) return;
  for (const [step, div] of Object.entries(onbDivs)) div.hidden = step !== onboarding.step;
  if (onboarding.step === 'find-dota' || onboarding.step === 'launch-option') renderOnboardingReport(onbDivs[onboarding.step], onboarding.report);
  if (onboarding.step === 'stratz') renderStratz(onboardingStratzView, stratz);
}

function render(state) {
  const { match, serverTime } = state;
  latest = state;
  const recent = match.lastPostAt !== undefined && serverTime - match.lastPostAt < CONNECTED_WITHIN_MS;
  if (recent) setBadge('connected', 'Connected to Dota 2');
  else setBadge('waiting', 'Waiting for Dota 2');
  const s = match.snapshot ?? {};
  renderHero(s.hero);
  stats.clock.textContent = clock(s.clockTime) ?? '-';
  stats.gold.textContent = number(s.gold) ?? '-';
  stats.netWorth.textContent = number(s.netWorth) ?? '-';
  stats.gpm.textContent = number(s.gpm) ?? '-';
  const rows = [
    ['Phase', match.phase.replaceAll('-', ' ')],
    ['Score', s.score && s.score.kills + ' / ' + s.score.deaths + ' / ' + s.score.assists],
    ['LH / DN', s.score && s.score.lastHits + ' / ' + s.score.denies],
  ];
  const buybackText = buyback(s.hero);
  if (buybackText !== undefined) rows.push(['Buyback', buybackText]);
  live.replaceChildren(...rows.flatMap(([label, value]) => {
    const dt = document.createElement('dt');
    const dd = document.createElement('dd');
    dt.textContent = label;
    dd.textContent = value ?? '-';
    return [dt, dd];
  }));
  renderItems(s.items, s.hero);
  renderDataSourcePicker(state.setup.dataSource, state.stratz.saved, state.build);
  renderAlgorithmTabs(state.setup.algorithm);
  renderShownCount(state.setup);
  renderBuild(state.setup.algorithm === 'stats-and-counters' ? state.counters : state.build, match.snapshot);
  renderSetup(state);
  renderStratz(stratzView, state.stratz);
  renderOnboarding(state.onboarding, state.stratz);
  if (!heroesRequested) {
    heroesRequested = true;
    loadHeroList();
  }
  if (!itemsRequested) {
    itemsRequested = true;
    loadItemList();
  }
}

// A locked phone can freeze the page's timers for longer than the server's heartbeat, so the
// browser's own EventSource retry can be left stuck on a dead connection. Force a fresh one
// whenever the page becomes visible again and the last message is older than that heartbeat.
const EVENT_STALE_MS = 15_000;
let events;
let lastEventAt = Date.now();

function connectEvents() {
  events = new EventSource('/events');
  events.onmessage = (event) => {
    lastEventAt = Date.now();
    render(JSON.parse(event.data));
  };
  events.onerror = () => setBadge('lost', 'Lost connection to the app');
}

function reconnectIfStale() {
  if (events.readyState === EventSource.CLOSED || Date.now() - lastEventAt > EVENT_STALE_MS) {
    events.close();
    connectEvents();
  }
}

connectEvents();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') reconnectIfStale();
});
window.addEventListener('pageshow', reconnectIfStale);
window.addEventListener('focus', reconnectIfStale);
</script>
</body>
</html>
`;
}
