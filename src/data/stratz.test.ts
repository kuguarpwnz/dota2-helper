import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { checkStratzToken, type TokenCheck } from './stratz.ts';
import type { Host } from '../setup/host.ts';

const TOKEN = 'test-token-not-real-0123456789';

const answering = (status: number, json: unknown): Host['postJson'] => () => Promise.resolve({ status, json });

describe('checkStratzToken', () => {
  test('maps each STRATZ answer to works, rejected, or unreachable', async () => {
    const cases: [string, Host['postJson'], TokenCheck][] = [
      ['200 with data', answering(200, { data: { __typename: 'Query' } }), 'works'],
      ['401', answering(401, { message: 'Unauthorized' }), 'rejected'],
      ['403', answering(403, { message: 'A bearer token is required for a request.' }), 'rejected'],
      ['a 403 HTML page from Cloudflare', answering(403, undefined), 'unreachable'],
      ['500', answering(500, undefined), 'unreachable'],
      ['a thrown error', () => Promise.reject(new Error('timeout')), 'unreachable'],
      ['200 without data', answering(200, { errors: [{ message: 'oops' }] }), 'unreachable'],
    ];
    for (const [name, postJson, expected] of cases) assert.equal(await checkStratzToken(postJson, TOKEN), expected, name);
  });

  test('posts the __typename query to STRATZ with the bearer token and the STRATZ_API User-Agent', async () => {
    const sent: { url: string; body: unknown; headers: Record<string, string> }[] = [];
    await checkStratzToken((url, body, headers) => {
      sent.push({ url, body, headers });
      return Promise.resolve({ status: 200, json: { data: { __typename: 'Query' } } });
    }, TOKEN);

    assert.equal(sent.length, 1);
    assert.equal(sent[0].url, 'https://api.stratz.com/graphql');
    assert.deepEqual(sent[0].body, { query: '{ __typename }' });
    assert.equal(sent[0].headers.authorization, `Bearer ${TOKEN}`);
    assert.equal(sent[0].headers['user-agent'], 'STRATZ_API');
  });
});
