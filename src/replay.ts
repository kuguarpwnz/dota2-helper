import { parseArgs } from 'node:util';
import { replayRecording } from './gsi/replay.ts';
import { appDataDir, ensureSecret } from './setup/app-data.ts';
import { GSI_PORT } from './setup/gsi-config.ts';
import { realHost } from './setup/host.ts';

const { values, positionals } = parseArgs({ allowPositionals: true, options: { speed: { type: 'string', default: '1' } } });
const speed = Number(values.speed);
if (positionals.length !== 1 || !(speed > 0) || !Number.isFinite(speed)) {
  console.error('Usage: npm run replay -- <recording.jsonl> [--speed <n>]');
  process.exit(1);
}

const token = ensureSecret(appDataDir(realHost()), 'gsi-token');
const startedAt = performance.now();
try {
  const { posts } = await replayRecording({ file: positionals[0], port: GSI_PORT, token, speed });
  console.log(`Sent ${posts} posts in ${((performance.now() - startedAt) / 1000).toFixed(1)} s`);
} catch (error) {
  if (((error as Error).cause as NodeJS.ErrnoException | undefined)?.code !== 'ECONNREFUSED') throw error;
  console.error('Start the app first with npm start.');
  process.exit(1);
}
