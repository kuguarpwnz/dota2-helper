import { appDataDir, ensureSecret } from './app-data.ts';
import { DEFAULT_GSI_RATE_SECONDS, ensureGsiConfig } from './gsi-config.ts';
import type { Host } from './host.ts';
import { checkLaunchOptions } from './launch-options.ts';
import { findDota, findSteamRoots, steamRootCandidates, type DotaInstall } from './steam.ts';

export type SetupStatus =
  | { kind: 'steam-not-found'; searched: string[] }
  | { kind: 'dota-not-installed'; steamRoots: string[] }
  | { kind: 'config-write-failed'; dota: DotaInstall; reason: string }
  | { kind: 'launch-option-missing'; dota: DotaInstall; configPath: string; configChanged: boolean }
  | { kind: 'ready'; dota: DotaInstall; configPath: string; configChanged: boolean };

export function runSetup(host: Host, gsiRateSeconds = DEFAULT_GSI_RATE_SECONDS): SetupStatus {
  const steamRoots = findSteamRoots(host);
  if (steamRoots.length === 0) return { kind: 'steam-not-found', searched: steamRootCandidates(host) };

  const dota = findDota(steamRoots);
  if (dota === undefined) return { kind: 'dota-not-installed', steamRoots };

  let config: { path: string; changed: boolean };
  try {
    config = ensureGsiConfig(dota.gsiDir, ensureSecret(appDataDir(host), 'gsi-token'), gsiRateSeconds);
  } catch (error) {
    return { kind: 'config-write-failed', dota, reason: error instanceof Error ? error.message : String(error) };
  }

  const checks = checkLaunchOptions(dota.steamRoot);
  // Usually there is exactly one relevant account. When Steam's own account files don't say
  // which one is active, a PC that has ever had more than one Steam login keeps every account's
  // folder; requiring all of them to have the flag would fail for the real one over a stale account.
  const ready = checks.some((check) => check.hasGsiFlag);
  return { kind: ready ? 'ready' : 'launch-option-missing', dota, configPath: config.path, configChanged: config.changed };
}

type Describers = { [K in SetupStatus['kind']]: (status: Extract<SetupStatus, { kind: K }>) => string[] };

const restartHint = (configChanged: boolean) =>
  configChanged ? ['If Dota 2 is already running, restart it so it loads the new config.'] : [];

const DESCRIBERS: Describers = {
  'steam-not-found': ({ searched }) => [
    'Steam was not found.',
    ...searched.map((dir) => `Searched ${dir}`),
  ],
  'dota-not-installed': ({ steamRoots }) => [
    ...steamRoots.map((root) => `Steam was found at ${root}`),
    'Dota 2 is not installed in any Steam library.',
  ],
  'config-write-failed': ({ dota, reason }) => [
    `Dota 2 was found at ${dota.libraryPath}`,
    `Could not write the Game State Integration config to ${dota.gsiDir}`,
    `Reason: ${reason}`,
  ],
  'launch-option-missing': ({ dota, configPath, configChanged }) => [
    `Dota 2 was found at ${dota.libraryPath}`,
    `Game State Integration config is at ${configPath}`,
    ...restartHint(configChanged),
    'Dota 2 is missing the -gamestateintegration launch option.',
    'In Steam, right-click Dota 2 and choose Properties.',
    'Add -gamestateintegration to Launch Options, then start Dota 2.',
    "This check reads Steam's saved settings, so an option you just added can show as missing until Steam saves them.",
  ],
  ready: ({ dota, configPath, configChanged }) => [
    `Dota 2 was found at ${dota.libraryPath}`,
    `Game State Integration config is at ${configPath}`,
    ...restartHint(configChanged),
    'Dota 2 is ready to send its game state.',
  ],
};

export function describeSetup(status: SetupStatus): string[] {
  const describe = DESCRIBERS[status.kind] as (status: SetupStatus) => string[];
  return describe(status);
}
