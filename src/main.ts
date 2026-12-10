import path from 'node:path';
import { parseArgs } from 'node:util';
import { startApp, type App } from './app.ts';
import { GSI_PORT } from './setup/gsi-config.ts';
import { realHost } from './setup/host.ts';

const UI_PORT = 38241;

const { values } = parseArgs({
  allowNegative: true,
  options: { record: { type: 'boolean', default: false }, open: { type: 'boolean', default: true } },
});
const recordTo = values.record ? path.join(import.meta.dirname, '..', 'recordings') : undefined;

let app: App;
try {
  app = await startApp({ host: realHost(), port: GSI_PORT, uiPort: UI_PORT, recordTo, openBrowser: values.open, log: console.log });
} catch (error) {
  const { code, port } = error as NodeJS.ErrnoException & { port?: number };
  if (code !== 'EADDRINUSE') throw error;
  console.error(`Port ${port} is already in use. Is dota2-helper already running?`);
  process.exit(1);
}

process.on('SIGINT', () => {
  console.log('dota2-helper stopped. The app and debug pages will not load until you start it again.');
  void app.close().then(() => process.exit(0));
});
