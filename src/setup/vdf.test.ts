import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseVdf, vdfGet } from './vdf.ts';

test('parseVdf unescapes a Windows library path and lookups ignore key case', () => {
  const parsed = parseVdf(String.raw`
    "libraryfolders"
    {
      "0"
      {
        "path"		"C:\\Program Files (x86)\\Steam"
        "apps" { "570" "123" }
      }
    }`);

  assert.equal(vdfGet(parsed, 'LibraryFolders', '0', 'PATH'), 'C:\\Program Files (x86)\\Steam');
  assert.equal(vdfGet(parsed, 'libraryfolders', '0', 'Apps', '570'), '123');
  assert.equal(vdfGet(parsed, 'libraryfolders', '1'), undefined);
  assert.equal(vdfGet(parsed, 'libraryfolders', '0', 'path', 'deeper'), undefined);
});

test('parseVdf unescapes quotes, newlines, and tabs', () => {
  const parsed = parseVdf(String.raw`"key" "say \"hi\"\n\tbye"`);

  assert.equal(vdfGet(parsed, 'key'), 'say "hi"\n\tbye');
});

test('parseVdf throws on unbalanced braces', () => {
  assert.throws(() => parseVdf('"a" { "b" "c"'));
  assert.throws(() => parseVdf('"a" "b" }'));
});
