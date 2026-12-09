import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Host } from './host.ts';

export const GSI_PORT = 38240;
export const GSI_CONFIG_FILE = 'gamestate_integration_dota2_helper.cfg';

const APP_NAME = 'dota2-helper';
const TOKEN_FILE = 'gsi-token';
const TOKEN_PATTERN = /^[0-9a-f]{48}$/;

export function appDataDir(host: Host): string {
  switch (host.platform) {
    case 'win32':
      return path.join(host.env.APPDATA || path.join(host.homeDir, 'AppData', 'Roaming'), APP_NAME);
    case 'darwin':
      return path.join(host.homeDir, 'Library', 'Application Support', APP_NAME);
    default:
      return path.join(host.env.XDG_CONFIG_HOME || path.join(host.homeDir, '.config'), APP_NAME);
  }
}

export function ensureToken(dir: string): string {
  const tokenPath = path.join(dir, TOKEN_FILE);
  const existing = fs.existsSync(tokenPath) ? fs.readFileSync(tokenPath, 'utf8').trim() : undefined;
  if (existing !== undefined && TOKEN_PATTERN.test(existing)) return existing;
  const token = crypto.randomBytes(24).toString('hex');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(tokenPath, token, { mode: 0o600 });
  return token;
}

export function renderGsiConfig(token: string): string {
  return `"${APP_NAME}"
{
\t"uri"\t\t"http://127.0.0.1:${GSI_PORT}/"
\t"timeout"\t"5.0"
\t"buffer"\t"0.1"
\t"throttle"\t"0.5"
\t"heartbeat"\t"30.0"
\t"auth"
\t{
\t\t"token"\t"${token}"
\t}
\t"data"
\t{
\t\t"provider"\t"1"
\t\t"map"\t\t"1"
\t\t"player"\t"1"
\t\t"hero"\t\t"1"
\t\t"items"\t\t"1"
\t}
}
`;
}

export function ensureGsiConfig(gsiDir: string, token: string): { path: string; changed: boolean } {
  const configPath = path.join(gsiDir, GSI_CONFIG_FILE);
  const wanted = Buffer.from(renderGsiConfig(token));
  const existing = fs.existsSync(configPath) ? fs.readFileSync(configPath) : undefined;
  if (existing?.equals(wanted)) return { path: configPath, changed: false };
  fs.mkdirSync(gsiDir, { recursive: true });
  fs.writeFileSync(configPath, wanted);
  return { path: configPath, changed: true };
}
