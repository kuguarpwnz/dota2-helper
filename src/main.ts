import packageJson from '../package.json' with { type: 'json' };
import { realHost } from './setup/host.ts';
import { describeSetup, runSetup } from './setup/setup.ts';

console.log(`dota2-helper ${packageJson.version} started on ${process.platform}, Node ${process.version}`);
for (const line of describeSetup(runSetup(realHost()))) console.log(line);
