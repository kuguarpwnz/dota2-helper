import fs from 'node:fs';
import path from 'node:path';
import { isJsonObject } from '../gsi/snapshot.ts';
import type { Host } from '../setup/host.ts';

export type TokenCheck = 'works' | 'rejected' | 'unreachable';
export type StratzStatus = { saved: boolean; check: Exclude<TokenCheck, 'rejected'> | undefined; checkedAt: number | undefined };
export const REJECTED_TOKEN = 'STRATZ rejected this token, so it was not saved. Copy it again from the API page.';

export const STRATZ_URL = 'https://api.stratz.com/graphql';
const STRATZ_USER_AGENT = 'STRATZ_API';
const TOKEN_FILE = 'stratz-token';
const TOKEN_PATTERN = /^[A-Za-z0-9._-]{20,4096}$/;

// Cloudflare blocks requests to STRATZ that lack this User-Agent.
export const stratzHeaders = (token: string) => ({ authorization: `Bearer ${token}`, 'user-agent': STRATZ_USER_AGENT });

export function parseStratzToken(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const token = value.trim();
  return TOKEN_PATTERN.test(token) ? token : undefined;
}

export function readStratzToken(dir: string): string | undefined {
  try {
    return parseStratzToken(fs.readFileSync(path.join(dir, TOKEN_FILE), 'utf8'));
  } catch {
    return undefined;
  }
}

export function saveStratzToken(dir: string, token: string): void {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, TOKEN_FILE), token, { mode: 0o600 });
}

export function removeStratzToken(dir: string): void {
  fs.rmSync(path.join(dir, TOKEN_FILE), { force: true });
}

export async function checkStratzToken(postJson: Host['postJson'], token: string): Promise<TokenCheck> {
  let reply: Awaited<ReturnType<Host['postJson']>>;
  try {
    reply = await postJson(STRATZ_URL, { query: '{ __typename }' }, stratzHeaders(token));
  } catch {
    return 'unreachable';
  }
  // Cloudflare also answers 403, with an HTML page, so only STRATZ's own JSON answer means the token is wrong.
  if ((reply.status === 401 || reply.status === 403) && isJsonObject(reply.json)) return 'rejected';
  const data = isJsonObject(reply.json) ? reply.json.data : undefined;
  return reply.status === 200 && isJsonObject(data) && typeof data.__typename === 'string' ? 'works' : 'unreachable';
}
