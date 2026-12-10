import fs from 'node:fs';
import path from 'node:path';

export const GSI_PORT = 38240;
export const GSI_CONFIG_FILE = 'gamestate_integration_dota2_helper.cfg';

export const GSI_RATE_ENV = 'DOTA2_HELPER_GSI_RATE';
export const DEFAULT_GSI_RATE_SECONDS = 1;
const MIN_GSI_RATE_SECONDS = 0.1;
const MAX_GSI_RATE_SECONDS = 10;

const APP_NAME = 'dota2-helper';

export function parseGsiRate(value: string | undefined): { seconds: number; warning: string | undefined } {
  if (value === undefined || value.trim() === '') return { seconds: DEFAULT_GSI_RATE_SECONDS, warning: undefined };
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= MIN_GSI_RATE_SECONDS && seconds <= MAX_GSI_RATE_SECONDS) {
    return { seconds: Math.round(seconds * 100) / 100, warning: undefined };
  }
  return {
    seconds: DEFAULT_GSI_RATE_SECONDS,
    warning: `Ignored ${GSI_RATE_ENV}=${JSON.stringify(value)}. Use a number of seconds from ${MIN_GSI_RATE_SECONDS} to ${MAX_GSI_RATE_SECONDS}. Dota sends updates at most every ${DEFAULT_GSI_RATE_SECONDS} s.`,
  };
}

export function renderGsiConfig(token: string, rateSeconds: number): string {
  return `"${APP_NAME}"
{
\t"uri"\t\t"http://127.0.0.1:${GSI_PORT}/"
\t"timeout"\t"5.0"
\t"buffer"\t"0.1"
\t"throttle"\t"${Number.isInteger(rateSeconds) ? rateSeconds.toFixed(1) : String(rateSeconds)}"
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

export function ensureGsiConfig(gsiDir: string, token: string, rateSeconds: number): { path: string; changed: boolean } {
  const configPath = path.join(gsiDir, GSI_CONFIG_FILE);
  const wanted = Buffer.from(renderGsiConfig(token, rateSeconds));
  const existing = fs.existsSync(configPath) ? fs.readFileSync(configPath) : undefined;
  if (existing?.equals(wanted)) return { path: configPath, changed: false };
  fs.mkdirSync(gsiDir, { recursive: true });
  fs.writeFileSync(configPath, wanted);
  return { path: configPath, changed: true };
}
