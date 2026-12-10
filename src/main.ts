import path from 'node:path';
import { parseArgs } from 'node:util';
import { startApp, type App } from './app.ts';
import { GSI_PORT } from './setup/gsi-config.ts';
import { realHost } from './setup/host.ts';

const { values } = parseArgs({ options: { record: { type: 'boolean', default: false } } });
const recordTo = values.record ? path.join(import.meta.dirname, '..', 'recordings') : undefined;

let app: App;
try {
  app = await startApp({ host: realHost(), port: GSI_PORT, recordTo, log: console.log });
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw error;
  console.error(`Port ${GSI_PORT} is already in use. Is dota2-helper already running?`);
  process.exit(1);
}

process.on('SIGINT', () => {
  console.log('dota2-helper stopped. The debug page will not load until you start it again.');
  void app.close().then(() => process.exit(0));
});
