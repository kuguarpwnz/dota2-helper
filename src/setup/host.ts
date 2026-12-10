import { spawn, spawnSync } from 'node:child_process';
import os from 'node:os';

export type Host = {
  platform: NodeJS.Platform;
  homeDir: string;
  env: NodeJS.ProcessEnv;
  readWindowsSteamPath: () => string | undefined;
  openUrl: (url: string) => void;
  networkInterfaces: () => NodeJS.Dict<os.NetworkInterfaceInfo[]>;
  fetchJson: (url: string) => Promise<unknown>;
  postJson: (url: string, body: unknown, headers: Record<string, string>) => Promise<{ status: number; json: unknown }>;
};

const FETCH_TIMEOUT_MS = 5000;
const POST_TIMEOUT_MS = 10_000;

export function realHost(): Host {
  return {
    platform: process.platform,
    homeDir: os.homedir(),
    env: process.env,
    readWindowsSteamPath,
    openUrl,
    networkInterfaces: os.networkInterfaces,
    fetchJson,
    postJson,
  };
}

async function fetchJson(url: string): Promise<unknown> {
  const response = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`${url} answered ${response.status}.`);
  return response.json();
}

async function postJson(url: string, body: unknown, headers: Record<string, string>): Promise<{ status: number; json: unknown }> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { ...headers, 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(POST_TIMEOUT_MS),
  });
  return { status: response.status, json: await response.json().catch(() => undefined) };
}

function readWindowsSteamPath(): string | undefined {
  const result = spawnSync('reg', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath'], {
    encoding: 'utf8',
    windowsHide: true,
  });
  if (result.status !== 0) return undefined;
  return /SteamPath\s+REG_SZ\s+(.+)$/m.exec(result.stdout)?.[1]?.trim() || undefined;
}

function openUrl(url: string): void {
  const [command, args] =
    process.platform === 'win32'
      ? ['rundll32', ['url.dll,FileProtocolHandler', url]]
      : [process.platform === 'darwin' ? 'open' : 'xdg-open', [url]];
  const child = spawn(command, args, { detached: true, stdio: 'ignore', windowsHide: true });
  child.on('error', () => undefined);
  child.unref();
}
