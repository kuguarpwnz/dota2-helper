import fs from 'node:fs';
import path from 'node:path';

export const GSI_PORT = 38240;
export const GSI_CONFIG_FILE = 'gamestate_integration_dota2_helper.cfg';

const APP_NAME = 'dota2-helper';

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
