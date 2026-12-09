import { spawnSync } from 'node:child_process';
import os from 'node:os';

export type Host = {
  platform: NodeJS.Platform;
  homeDir: string;
  env: NodeJS.ProcessEnv;
  readWindowsSteamPath: () => string | undefined;
};

export function realHost(): Host {
  return {
    platform: process.platform,
    homeDir: os.homedir(),
    env: process.env,
    readWindowsSteamPath,
  };
}

function readWindowsSteamPath(): string | undefined {
  const result = spawnSync('reg', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath'], {
    encoding: 'utf8',
    windowsHide: true,
  });
  if (result.status !== 0) return undefined;
  return /SteamPath\s+REG_SZ\s+(.+)$/m.exec(result.stdout)?.[1]?.trim() || undefined;
}
