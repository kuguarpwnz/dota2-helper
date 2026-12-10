import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import FIXTURE_ITEMS from '../../data/fixtures/opendota/items.json' with { type: 'json' };
import { parseItems } from '../../data/items.ts';
import { saveStratzToken, STRATZ_URL } from '../../data/stratz.ts';
import type { ProviderContext } from '../../stats/provider.ts';
import { ANTI_MAGE_CARRY } from './fixture.ts';
import { ITEM_PURCHASES_QUERY, MIN_MATCHES, REJECTED_SAVED_TOKEN, sampleSize, stratz } from './provider.ts';
import { parseItemPurchases } from './parse.ts';

const TOKEN = 'test-token-not-real-0123456789';
const now = 1_800_000_000_000;
const SIX_HOURS = 6 * 60 * 60 * 1000;
const dirs: string[] = [];
after(() => {
  for (const dir of dirs) fs.rmSync(dir, { recursive: true, force: true });
});

function tempDir({ token = true } = {}): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dota2-helper-stratz-test-'));
  dirs.push(dir);
  if (token) saveStratzToken(dir, TOKEN);
  return dir;
}

type Post = { url: string; body: unknown; headers: Record<string, string> };
type Reply = Awaited<ReturnType<ProviderContext['postJson']>>;

function context(dir: string, posts: Post[], reply: Reply | Error, at = now): ProviderContext {
  return {
    dir,
    items: parseItems(FIXTURE_ITEMS),
    fetchJson: () => Promise.reject(new Error('STRATZ never uses GET')),
    postJson: (url, body, headers) => (posts.push({ url, body, headers }), reply instanceof Error ? Promise.reject(reply) : Promise.resolve(reply)),
    now: at,
    refreshAfterMs: SIX_HOURS,
  };
}

const OK: Reply = { status: 200, json: ANTI_MAGE_CARRY };

describe('stratz.load', () => {
  test('without a token it loads nothing and asks STRATZ nothing', async () => {
    const posts: Post[] = [];

    assert.deepEqual(await stratz.load({ heroId: 1, patch: '7.42', position: 1 }, context(tempDir({ token: false }), posts, OK)), {
      slices: [],
      fetched: false,
    });
    assert.equal(posts.length, 0);
  });

  test('asks once for the hero and position in Divine–Immortal with the token, then reads the saved answer', async () => {
    const dir = tempDir();
    const posts: Post[] = [];

    const first = await stratz.load({ heroId: 1, patch: '7.42', position: 1 }, context(dir, posts, OK));
    const again = await stratz.load({ heroId: 1, patch: '7.42', position: 1 }, context(dir, posts, new Error('offline'), now + 1000));

    assert.ok('slices' in first && 'slices' in again);
    assert.equal(first.fetched, true);
    assert.equal(again.fetched, false);
    assert.deepEqual(again.slices, first.slices);
    assert.deepEqual(posts, [
      {
        url: STRATZ_URL,
        body: { query: ITEM_PURCHASES_QUERY, variables: { heroId: 1, positionIds: ['POSITION_1'], bracketBasicIds: ['DIVINE_IMMORTAL'] } },
        headers: { authorization: `Bearer ${TOKEN}`, 'user-agent': 'STRATZ_API' },
      },
    ]);
    const saved = fs.readdirSync(path.join(dir, 'item-stats', 'stratz', '7.42'));
    assert.deepEqual(saved, ['1-position-1-divine-immortal.json']);
    assert.ok(!fs.readFileSync(path.join(dir, 'item-stats', 'stratz', '7.42', saved[0]), 'utf8').includes(TOKEN));
  });

  test('with no position picked it asks for every position and saves that answer apart', async () => {
    const dir = tempDir();
    const posts: Post[] = [];

    const result = await stratz.load({ heroId: 1, patch: '7.42' }, context(dir, posts, OK));

    assert.ok('slices' in result);
    assert.equal(result.slices[0].position, undefined);
    assert.deepEqual((posts[0].body as { variables: unknown }).variables, { heroId: 1, positionIds: null, bracketBasicIds: ['DIVINE_IMMORTAL'] });
    assert.deepEqual(fs.readdirSync(path.join(dir, 'item-stats', 'stratz', '7.42')), ['1-any-divine-immortal.json']);
  });

  test('a failed refresh keeps the saved answer and says why', async () => {
    const dir = tempDir();
    await stratz.load({ heroId: 1, patch: '7.42', position: 1 }, context(dir, [], OK));

    const stale = await stratz.load({ heroId: 1, patch: '7.42', position: 1 }, context(dir, [], new Error('offline'), now + SIX_HOURS));

    assert.ok('slices' in stale);
    assert.equal(stale.slices.length, 1);
    assert.equal(stale.refreshError, 'offline');
  });

  test('says when STRATZ rejects the token, answers an error, or is blocked by Cloudflare', async () => {
    const load = (reply: Reply) => stratz.load({ heroId: 1, patch: '7.42', position: 1 }, context(tempDir(), [], reply));

    assert.deepEqual(await load({ status: 403, json: { message: 'Forbidden' } }), { error: REJECTED_SAVED_TOKEN });
    assert.deepEqual(await load({ status: 403, json: undefined }), { error: 'STRATZ answered 403.' });
    assert.deepEqual(await load({ status: 200, json: { errors: [{ message: 'Field "time" not found' }] } }), {
      error: 'STRATZ answered with an error: Field "time" not found',
    });
    assert.deepEqual(await load({ status: 200, json: { data: {} } }), {
      error: 'STRATZ answered in an unexpected shape: data.heroStats is missing or not an object.',
    });
  });

  const scaled = (factor: number) =>
    JSON.parse(JSON.stringify(ANTI_MAGE_CARRY, (key, value: unknown) => (key === 'matchCount' || key === 'winCount' ? Math.floor((value as number) * factor) : value))) as unknown;
  const groupsOf = (body: unknown) => (body as { variables: { bracketBasicIds: string[] | null } }).variables.bracketBasicIds;

  async function widen(enoughFrom: number) {
    const dir = tempDir();
    const posts: Post[] = [];
    const thin = scaled(0.001);
    const reply: ProviderContext['postJson'] = (url, body, headers) => {
      posts.push({ url, body, headers });
      const groups = groupsOf(body)?.length ?? 4;
      return Promise.resolve({ status: 200, json: groups >= enoughFrom ? ANTI_MAGE_CARRY : thin });
    };
    const first = await stratz.load({ heroId: 1, patch: '7.42', position: 1 }, { ...context(dir, posts, OK), postJson: reply });
    const again = await stratz.load({ heroId: 1, patch: '7.42', position: 1 }, { ...context(dir, posts, OK), postJson: reply, now: now + 1000 });
    assert.ok('slices' in first && 'slices' in again);
    assert.deepEqual(again.slices, first.slices, 'the second load reads every saved step without asking STRATZ');
    const parsed = parseItemPurchases(thin, parseItems(FIXTURE_ITEMS));
    assert.ok('purchases' in parsed && sampleSize(parsed.purchases) < MIN_MATCHES);
    return { slice: first.slices[0], asked: posts.map((post) => groupsOf(post.body)), files: fs.readdirSync(path.join(dir, 'item-stats', 'stratz', '7.42')) };
  }

  test('with too few Divine–Immortal games it adds the next rank group down until there are enough', async () => {
    const { slice, asked, files } = await widen(3);

    assert.deepEqual(asked, [['DIVINE_IMMORTAL'], ['DIVINE_IMMORTAL', 'LEGEND_ANCIENT'], ['DIVINE_IMMORTAL', 'LEGEND_ANCIENT', 'CRUSADER_ARCHON']]);
    assert.deepEqual(slice.brackets, ['divine-immortal', 'legend-ancient', 'crusader-archon']);
    assert.equal(slice.label, 'STRATZ item purchases, Crusader–Immortal');
    assert.deepEqual(files.toSorted(), [
      '1-position-1-divine-immortal+legend-ancient+crusader-archon.json',
      '1-position-1-divine-immortal+legend-ancient.json',
      '1-position-1-divine-immortal.json',
    ]);
  });

  test('when every rank group is thin it uses all ranks', async () => {
    const { slice, asked } = await widen(4);

    assert.equal(asked.length, 4);
    assert.equal(asked[3], null);
    assert.equal(slice.brackets, undefined);
    assert.equal(slice.label, 'STRATZ item purchases, all ranks');
  });

  test('enough Divine–Immortal games keep the Divine–Immortal answer', async () => {
    const result = await stratz.load({ heroId: 1, patch: '7.42', position: 1 }, context(tempDir(), [], OK));

    assert.ok('slices' in result);
    assert.deepEqual(result.slices[0].brackets, ['divine-immortal']);
    assert.equal(result.slices[0].label, 'STRATZ item purchases, Divine–Immortal');
  });
});
