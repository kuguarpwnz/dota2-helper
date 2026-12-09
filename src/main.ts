import packageJson from '../package.json' with { type: 'json' };

console.log(`dota2-helper ${packageJson.version} started on ${process.platform}, Node ${process.version}`);
