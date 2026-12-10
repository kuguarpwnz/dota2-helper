export const PAGE_CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src data:";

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
  .qr svg { width: 240px; height: 240px; display: block; }
  .url { font-family: ui-monospace, monospace; font-size: 0.875rem; }
  @media (max-width: 899px) {
    #setup:not(.needed) { display: none; }
  }
  @media (min-width: 900px) {
    main { display: grid; grid-template-columns: 1fr 1fr; grid-template-rows: auto 1fr; gap: 0 1rem; align-items: start; }
    #connect { display: block; grid-row: span 2; grid-column: 2; }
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
const badge = document.getElementById('badge');
const live = document.getElementById('live');
const setup = document.getElementById('setup');

function setBadge(status, text) {
  badge.dataset.status = status;
  badge.textContent = text;
}

function clock(seconds) {
  if (seconds === undefined) return undefined;
  const abs = Math.abs(seconds);
  return (seconds < 0 ? '-' : '') + Math.floor(abs / 60) + ':' + String(Math.floor(abs % 60)).padStart(2, '0');
}

function render({ match, serverTime }) {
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
}

const events = new EventSource('/events');
events.onmessage = (event) => render(JSON.parse(event.data));
events.onerror = () => setBadge('lost', 'Lost connection to the app');
</script>
</body>
</html>
`;
}
