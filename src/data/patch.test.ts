import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import PATCHES from './fixtures/opendota/patch.json' with { type: 'json' };
import { loadPatch, PATCH_URL } from './patch.ts';

const MINUTE_MS = 60 * 1000;
const now = 1_800_000_000_000;
const offline = () => Promise.reject(new Error('offline'));
const dirs: string[] = [];
after(() => {
  for (const dir of dirs) fs.rmSync(dir, { recursive: true, force: true });
});

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dota2-helper-patch-test-'));
  dirs.push(dir);
  return dir;
}

describe('loadPatch', () => {
  test('returns the newest patch name and checks OpenDota again after an hour', async () => {
    const dir = tempDir();
    const fetched: string[] = [];
    const fetchJson = (url: string) => (fetched.push(url), Promise.resolve(PATCHES));
    const load = (at: number) => loadPatch({ dir, now: at, log: () => undefined, fetchJson });

    assert.equal(await load(now), '7.42');
    assert.equal(await load(now + 59 * MINUTE_MS), '7.42');
    assert.deepEqual(fetched, [PATCH_URL]);
    await load(now + 61 * MINUTE_MS);
    assert.deepEqual(fetched, [PATCH_URL, PATCH_URL]);
  });

  test('keeps the saved patch while offline', async () => {
    const dir = tempDir();
    await loadPatch({ dir, now, log: () => undefined, fetchJson: () => Promise.resolve(PATCHES) });

    assert.equal(await loadPatch({ dir, now: now + 30 * 24 * 60 * MINUTE_MS, log: () => undefined, fetchJson: offline }), '7.42');
  });

  test('with no saved patch and no network, returns no patch and logs why', async () => {
    const lines: string[] = [];

    assert.equal(await loadPatch({ dir: tempDir(), now, log: (line) => lines.push(line), fetchJson: offline }), undefined);
    assert.deepEqual(lines, ['Could not load the current patch from OpenDota. Item statistics load after you restart the app online.']);
  });

  test('ignores patch names that are not version numbers', async () => {
    const patch = await loadPatch({
      dir: tempDir(),
      now,
      log: () => undefined,
      fetchJson: () => Promise.resolve([...PATCHES, { name: '../../x', id: 99 }, { id: 100 }]),
    });
    assert.equal(patch, '7.42');
  });
});
