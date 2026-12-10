import fs from 'node:fs';
import path from 'node:path';
import { readVdfFile } from './steam.ts';
import { vdfGet, type VdfObject } from './vdf.ts';

export type LaunchOptionCheck = { accountId: string; hasGsiFlag: boolean };

const GSI_FLAG = '-gamestateintegration';
const STEAM_ID64_BASE = 76561197960265728n;
const DOTA_APP_PATH = ['UserLocalConfigStore', 'Software', 'Valve', 'Steam', 'apps', '570'];

export function checkLaunchOptions(steamRoot: string): LaunchOptionCheck[] {
  const accountId = mostRecentAccountId(steamRoot) ?? autoLoginAccountId(steamRoot);
  const accountIds = accountId === undefined ? accountsWithDotaEntry(steamRoot) : [accountId];
  return accountIds.map((id) => {
    const launchOptions = readDotaEntry(steamRoot, id)?.launchOptions ?? '';
    return { accountId: id, hasGsiFlag: launchOptions.split(/\s+/).includes(GSI_FLAG) };
  });
}

function steamIdToAccountId(steamId: string): string {
  return String(BigInt(steamId) - STEAM_ID64_BASE);
}

function mostRecentAccountId(steamRoot: string): string | undefined {
  const users = loginUsers(steamRoot);
  if (users === undefined) return undefined;
  const steamId = Object.keys(users).find((id) => {
    const user = users[id];
    return /^\d+$/.test(id) && typeof user !== 'string' && vdfGet(user, 'MostRecent') === '1';
  });
  return steamId === undefined ? undefined : steamIdToAccountId(steamId);
}

// A PC with more than one Steam account logged in at some point keeps every account's folder, with
// no reliable "MostRecent" flag if Steam's own idea of the active one is out of date. config.vdf's
// AutoLoginUser names the account Steam signs in as, which is closer to "the one actually being used".
function autoLoginAccountId(steamRoot: string): string | undefined {
  const config = readVdfFile(path.join(steamRoot, 'config', 'config.vdf'));
  const autoLoginUser = config && vdfGet(config, 'InstallConfigStore', 'Software', 'Valve', 'Steam', 'AutoLoginUser');
  if (typeof autoLoginUser !== 'string' || autoLoginUser === '') return undefined;
  const users = loginUsers(steamRoot);
  if (users === undefined) return undefined;
  const steamId = Object.keys(users).find((id) => {
    const user = users[id];
    if (!/^\d+$/.test(id) || typeof user === 'string') return false;
    const accountName = vdfGet(user, 'AccountName');
    return typeof accountName === 'string' && accountName.toLowerCase() === autoLoginUser.toLowerCase();
  });
  return steamId === undefined ? undefined : steamIdToAccountId(steamId);
}

function loginUsers(steamRoot: string): VdfObject | undefined {
  const file = readVdfFile(path.join(steamRoot, 'config', 'loginusers.vdf'));
  const users = file && vdfGet(file, 'users');
  return users === undefined || typeof users === 'string' ? undefined : users;
}

function accountsWithDotaEntry(steamRoot: string): string[] {
  let accountIds: string[];
  try {
    accountIds = fs.readdirSync(path.join(steamRoot, 'userdata'));
  } catch {
    return [];
  }
  return accountIds.filter((accountId) => readDotaEntry(steamRoot, accountId) !== undefined);
}

function readDotaEntry(steamRoot: string, accountId: string): { launchOptions?: string } | undefined {
  const localConfig = readVdfFile(path.join(steamRoot, 'userdata', accountId, 'config', 'localconfig.vdf'));
  const dota = localConfig && vdfGet(localConfig, ...DOTA_APP_PATH);
  if (dota === undefined || typeof dota === 'string') return undefined;
  const launchOptions = vdfGet(dota, 'LaunchOptions');
  return { launchOptions: typeof launchOptions === 'string' ? launchOptions : undefined };
}
