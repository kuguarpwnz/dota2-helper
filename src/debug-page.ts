export const DEBUG_PAGE_CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'";

export const DEBUG_PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<title>dota2-helper debug</title>
<style>
  body { font: 14px system-ui, sans-serif; margin: 1rem; background: #121417; color: #e6e6e6; }
  th { text-align: left; padding-right: 1rem; color: #9aa4b1; font-weight: 600; }
  td { white-space: pre-line; }
  pre { background: #1c1f24; border: 1px solid #2a2e35; border-radius: 6px; padding: 0.5rem; overflow: auto; color: inherit; }
</style>
</head>
<body>
<table><tbody id="fields"></tbody></table>
<pre id="raw"></pre>
<script>
const fields = document.getElementById('fields');
const raw = document.getElementById('raw');

function clock(seconds) {
  if (seconds === undefined) return undefined;
  const abs = Math.abs(seconds);
  return (seconds < 0 ? '-' : '') + Math.floor(abs / 60) + ':' + String(Math.floor(abs % 60)).padStart(2, '0');
}

function slots(items) {
  return items.map((item) => item ?? '-').join(', ');
}

function render(state) {
  const s = state.snapshot ?? {};
  const items = s.items;
  const rows = [
    ['Phase', state.phase],
    ['Match ID', state.matchId],
    ['Clock', clock(s.clockTime)],
    ['Hero', s.hero && s.hero.name + ', level ' + s.hero.level + (s.hero.alive ? '' : ', dead')],
    ['Score', s.score && s.score.kills + ' / ' + s.score.deaths + ' / ' + s.score.assists + ', last hits ' + s.score.lastHits + ', denies ' + s.score.denies],
    ['Gold', s.gold],
    ['Net worth', s.netWorth],
    ['GPM', s.gpm],
    ['Inventory', items && slots(items.inventory)],
    ['Backpack', items && slots(items.backpack)],
    ['Stash', items && slots(items.stash)],
    ['Neutral', items && (items.neutral ?? '-')],
    ['Stats slices', state.statsSlices.map((slice) => slice.label + ', ' + slice.hero + (slice.position ? ', position ' + slice.position : '') + ', patch ' + slice.patch + ', ' + slice.rows + ' rows, downloaded ' + new Date(slice.fetchedAt).toLocaleString()).join('\\n') || 'none loaded'],
    ['Last post', state.lastPostAt === undefined ? 'never' : Math.round((Date.now() - state.lastPostAt) / 1000) + ' s ago'],
  ];
  fields.replaceChildren(...rows.map(([label, value]) => {
    const row = document.createElement('tr');
    const th = document.createElement('th');
    const td = document.createElement('td');
    th.textContent = label;
    td.textContent = value ?? '-';
    row.append(th, td);
    return row;
  }));
  raw.textContent = JSON.stringify(state.snapshot ?? null, null, 2);
}

async function poll() {
  try {
    const response = await fetch('/debug/state');
    render(await response.json());
  } catch (error) {
    raw.textContent = 'The app is not answering: ' + error;
  }
  setTimeout(poll, 1000);
}

poll();
</script>
</body>
</html>
`;
