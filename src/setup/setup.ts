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

// status says what the app found. steps say what to do about it, in order, and note adds a caveat to the steps.
export type SetupReport = { status: [label: string, value: string][]; steps: string[]; note: string | undefined };

type Describers = { [K in SetupStatus['kind']]: (status: Extract<SetupStatus, { kind: K }>) => SetupReport };

const LAUNCH_OPTION = '-gamestateintegration';
const RESTART_APP = 'Restart this app.';

const DESCRIBERS: Describers = {
  'steam-not-found': ({ searched }) => ({
    status: [['Steam', 'Not found'], ...searched.map((dir): [string, string] => ['Searched', dir])],
    steps: ['Install Steam and Dota 2.', RESTART_APP],
    note: undefined,
  }),
  'dota-not-installed': ({ steamRoots }) => ({
    status: [...steamRoots.map((root): [string, string] => ['Steam', root]), ['Dota 2', 'Not installed']],
    steps: ['Install Dota 2 in Steam.', RESTART_APP],
    note: undefined,
  }),
  'config-write-failed': ({ dota, reason }) => ({
    status: [
      ['Dota 2', dota.libraryPath],
      ['GSI config', `Could not write to ${dota.gsiDir}: ${reason}`],
    ],
    steps: ['Make sure that folder exists and can be written to.', RESTART_APP],
    note: undefined,
  }),
  'launch-option-missing': ({ dota, configPath, configChanged }) => ({
    status: [
      ['Dota 2', dota.libraryPath],
      ['GSI config', configPath],
      ['Launch option', `${LAUNCH_OPTION} is missing`],
    ],
    steps: [
      'In Steam, right-click Dota 2 and choose Properties.',
      `Add ${LAUNCH_OPTION} to Launch Options.`,
      configChanged ? 'Start Dota 2. If it is already running, restart it.' : 'Start Dota 2.',
    ],
    note: "The app reads Steam's saved settings, so an option you just added can show as missing until Steam saves them.",
  }),
  ready: ({ dota, configPath, configChanged }) => ({
    status: [
      ['Dota 2', dota.libraryPath],
      ['GSI config', configPath],
      ['Launch option', `${LAUNCH_OPTION} is set`],
    ],
    steps: configChanged ? ['If Dota 2 is already running, restart it so it loads the new config.'] : [],
    note: undefined,
  }),
};

export function describeSetup(status: SetupStatus): SetupReport {
  const describe = DESCRIBERS[status.kind] as (status: SetupStatus) => SetupReport;
  return describe(status);
}

export function setupLogLines({ status, steps, note }: SetupReport): string[] {
  return [
    ...status.map(([label, value]) => `${label}: ${value}`),
    ...(steps.length === 0 ? [] : ['To do:', ...steps.map((step, i) => `  ${i + 1}. ${step}`)]),
    ...(note === undefined ? [] : [note]),
  ];
}
