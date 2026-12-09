import fs from 'node:fs';
import path from 'node:path';
import { readVdfFile } from './steam.ts';
import { vdfGet } from './vdf.ts';

export type LaunchOptionCheck = { accountId: string; hasGsiFlag: boolean };

const GSI_FLAG = '-gamestateintegration';
const STEAM_ID64_BASE = 76561197960265728n;
const DOTA_APP_PATH = ['UserLocalConfigStore', 'Software', 'Valve', 'Steam', 'apps', '570'];

export function checkLaunchOptions(steamRoot: string): LaunchOptionCheck[] {
  const mostRecent = mostRecentAccountId(steamRoot);
  const accountIds = mostRecent === undefined ? accountsWithDotaEntry(steamRoot) : [mostRecent];
  return accountIds.map((accountId) => {
    const launchOptions = readDotaEntry(steamRoot, accountId)?.launchOptions ?? '';
    return { accountId, hasGsiFlag: launchOptions.split(/\s+/).includes(GSI_FLAG) };
  });
}

function mostRecentAccountId(steamRoot: string): string | undefined {
  const loginUsers = readVdfFile(path.join(steamRoot, 'config', 'loginusers.vdf'));
  const users = loginUsers && vdfGet(loginUsers, 'users');
  if (users === undefined || typeof users === 'string') return undefined;
  const steamId = Object.keys(users).find((id) => {
    const user = users[id];
    return /^\d+$/.test(id) && typeof user !== 'string' && vdfGet(user, 'MostRecent') === '1';
  });
  return steamId === undefined ? undefined : String(BigInt(steamId) - STEAM_ID64_BASE);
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
