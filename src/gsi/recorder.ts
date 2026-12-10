import fs from 'node:fs';
import path from 'node:path';
import { isJsonObject } from './snapshot.ts';

const PERSONAL_PLAYER_FIELDS = ['steamid', 'accountid', 'name'];
const FIRST_SCRUBBED_MATCH_ID = 1000000001;

export function scrubPost(raw: unknown, matchIds: Map<string, string>): unknown {
  if (!isJsonObject(raw)) return raw;
  const post = structuredClone(raw);
  delete post.auth;
  for (const section of [post, post.previously, post.added]) {
    if (!isJsonObject(section)) continue;
    if (isJsonObject(section.player)) {
      for (const field of PERSONAL_PLAYER_FIELDS) delete section.player[field];
    }
    if (isJsonObject(section.map) && typeof section.map.matchid === 'string' && section.map.matchid !== '0') {
      section.map.matchid = scrubbedMatchId(section.map.matchid, matchIds);
    }
  }
  return post;
}

function scrubbedMatchId(matchId: string, matchIds: Map<string, string>): string {
  let scrubbed = matchIds.get(matchId);
  if (scrubbed === undefined) {
    scrubbed = String(FIRST_SCRUBBED_MATCH_ID + matchIds.size);
    matchIds.set(matchId, scrubbed);
  }
  return scrubbed;
}

export function createRecorder(dir: string, now: () => number = Date.now): { path: string; record(raw: unknown): void } {
  const filePath = path.join(dir, `${new Date(now()).toISOString().replaceAll(':', '-')}.jsonl`);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(filePath, '', { flag: 'wx' });
  const matchIds = new Map<string, string>();
  let firstPostAt: number | undefined;
  return {
    path: filePath,
    record(raw) {
      const at = now();
      firstPostAt ??= at;
      fs.appendFileSync(filePath, `${JSON.stringify({ t: at - firstPostAt, post: scrubPost(raw, matchIds) })}\n`);
    },
  };
}
