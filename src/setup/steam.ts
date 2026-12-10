import fs from 'node:fs';
import path from 'node:path';
import type { Host } from './host.ts';
import { parseVdf, vdfGet, type VdfObject } from './vdf.ts';

const DOTA_APP_ID = '570';

const STEAM_ROOTS: Partial<Record<NodeJS.Platform, (host: Host) => (string | undefined)[]>> = {
  win32: (host) => {
    const registryPath = host.readWindowsSteamPath();
    return [
      registryPath && path.normalize(registryPath),
      host.env['ProgramFiles(x86)'] && path.join(host.env['ProgramFiles(x86)'], 'Steam'),
      host.env.ProgramFiles && path.join(host.env.ProgramFiles, 'Steam'),
    ];
  },
  darwin: (host) => [path.join(host.homeDir, 'Library', 'Application Support', 'Steam')],
  linux: (host) => [
    path.join(host.homeDir, '.steam', 'steam'),
    path.join(host.homeDir, '.steam', 'root'),
    path.join(host.homeDir, '.local', 'share', 'Steam'),
    path.join(host.homeDir, '.var', 'app', 'com.valvesoftware.Steam', '.local', 'share', 'Steam'),
    path.join(host.homeDir, 'snap', 'steam', 'common', '.local', 'share', 'Steam'),
  ],
};

export function steamRootCandidates(host: Host): string[] {
  const candidates = STEAM_ROOTS[host.platform]?.(host) ?? [];
  return candidates.filter((candidate): candidate is string => Boolean(candidate));
}

export function findSteamRoots(host: Host): string[] {
  const byRealPath = new Map<string, string>();
  for (const candidate of steamRootCandidates(host)) {
    if (!isDirectory(candidate)) continue;
    // Windows paths are case-insensitive, and realpathSync does not reliably correct casing there,
    // so two candidates pointing at the same folder can otherwise survive as "different" real paths.
    const realPath = fs.realpathSync(candidate);
    const key = host.platform === 'win32' ? realPath.toLowerCase() : realPath;
    if (!byRealPath.has(key)) byRealPath.set(key, candidate);
  }
  return [...byRealPath.values()];
}

export type DotaInstall = { steamRoot: string; libraryPath: string; gsiDir: string };

export function findDota(steamRoots: string[]): DotaInstall | undefined {
  for (const steamRoot of steamRoots) {
    for (const libraryPath of [...listedLibraries(steamRoot), steamRoot]) {
      const dotaGameDir = path.join(libraryPath, 'steamapps', 'common', 'dota 2 beta', 'game', 'dota');
      const manifest = path.join(libraryPath, 'steamapps', `appmanifest_${DOTA_APP_ID}.acf`);
      if (fs.existsSync(manifest) && isDirectory(dotaGameDir)) {
        return { steamRoot, libraryPath, gsiDir: path.join(dotaGameDir, 'cfg', 'gamestate_integration') };
      }
    }
  }
  return undefined;
}

function listedLibraries(steamRoot: string): string[] {
  const folders = readVdfFile(path.join(steamRoot, 'steamapps', 'libraryfolders.vdf'));
  const libraries = folders && vdfGet(folders, 'libraryfolders');
  if (libraries === undefined || typeof libraries === 'string') return [];
  return Object.values(libraries).flatMap((library) => {
    const libraryPath = typeof library === 'string' ? undefined : vdfGet(library, 'path');
    return typeof libraryPath === 'string' ? [libraryPath] : [];
  });
}

export function readVdfFile(filePath: string): VdfObject | undefined {
  try {
    return parseVdf(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return undefined;
  }
}

function isDirectory(dir: string): boolean {
  return fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory() ?? false;
}
