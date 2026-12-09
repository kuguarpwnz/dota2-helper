import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

test('main prints the startup line and exits 0', () => {
  const result = spawnSync(process.execPath, [path.join(import.meta.dirname, 'main.ts')], {
    encoding: 'utf8',
  });

  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^dota2-helper \d+\.\d+\.\d+ started on (win32|darwin|linux), Node v\d+/);
});
