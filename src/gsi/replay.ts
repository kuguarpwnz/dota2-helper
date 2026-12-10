import fs from 'node:fs';
import { setTimeout } from 'node:timers/promises';
import { isJsonObject } from './snapshot.ts';

type RecordingEntry = { t: number; post: Record<string, unknown> };

export async function replayRecording(options: { file: string; port: number; token: string; speed: number }): Promise<{ posts: number }> {
  const { file, port, token, speed } = options;
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  let previousT: number | undefined;
  let posts = 0;
  for (const [index, line] of lines.entries()) {
    if (line.trim() === '') continue;
    const lineNumber = index + 1;
    const entry = parseEntry(line);
    if (entry === undefined) throw new Error(`Line ${lineNumber} of ${file} is not a recording entry.`);
    if (previousT !== undefined) await setTimeout(Math.max(0, (entry.t - previousT) / speed));
    previousT = entry.t;
    const response = await fetch(`http://127.0.0.1:${port}/`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...entry.post, auth: { token } }),
    });
    await response.arrayBuffer();
    if (response.status !== 200) throw new Error(`The app answered ${response.status} to line ${lineNumber} of ${file}.`);
    posts++;
  }
  return { posts };
}

function parseEntry(line: string): RecordingEntry | undefined {
  let entry: unknown;
  try {
    entry = JSON.parse(line);
  } catch {
    return undefined;
  }
  return isJsonObject(entry) && typeof entry.t === 'number' && isJsonObject(entry.post)
    ? { t: entry.t, post: entry.post }
    : undefined;
}
