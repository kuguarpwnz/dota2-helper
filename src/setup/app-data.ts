import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Host } from './host.ts';

const APP_NAME = 'dota2-helper';
const SECRET_PATTERN = /^[0-9a-f]{48}$/;

export type SecretFile = 'gsi-token' | 'ui-key';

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

export function ensureSecret(dir: string, file: SecretFile): string {
  const secretPath = path.join(dir, file);
  const existing = fs.existsSync(secretPath) ? fs.readFileSync(secretPath, 'utf8').trim() : undefined;
  if (existing !== undefined && SECRET_PATTERN.test(existing)) return existing;
  const secret = crypto.randomBytes(24).toString('hex');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(secretPath, secret, { mode: 0o600 });
  return secret;
}
