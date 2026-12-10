import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { appDataDir } from './app-data.ts';
import { GSI_CONFIG_FILE, GSI_RATE_ENV, parseGsiRate } from './gsi-config.ts';
import type { Host } from './host.ts';
import { checkLaunchOptions } from './launch-options.ts';
import { describeSetup, runSetup, setupLogLines, type SetupStatus } from './setup.ts';
import { findSteamRoots } from './steam.ts';
import { parseVdf, vdfGet } from './vdf.ts';

const tempDirs: string[] = [];

after(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
});

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dota2-helper-test-'));
  tempDirs.push(dir);
  return dir;
}

function writeFile(filePath: string, text: string): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, text);
}

function fakeHost(homeDir: string, overrides: Partial<Host> = {}): Host {
  return {
    platform: 'darwin',
    homeDir,
    env: {},
    readWindowsSteamPath: () => undefined,
    openUrl: () => undefined,
    networkInterfaces: () => ({}),
    fetchJson: () => Promise.reject(new Error('offline')),
    postJson: () => Promise.reject(new Error('offline')),
    ...overrides,
  };
}

const vdfString = (value: string) => `"${value.replaceAll('\\', '\\\\')}"`;

function writeLibraryFolders(steamRoot: string, libraries: string[]): void {
  const entries = libraries.map((library, i) => `"${i}" { "path" ${vdfString(library)} "apps" { } }`);
  writeFile(path.join(steamRoot, 'steamapps', 'libraryfolders.vdf'), `"libraryfolders" { ${entries.join(' ')} }`);
}

function dotaGameDir(library: string): string {
  return path.join(library, 'steamapps', 'common', 'dota 2 beta', 'game', 'dota');
}

function installDota(library: string): string {
  writeFile(path.join(library, 'steamapps', 'appmanifest_570.acf'), '"AppState" { "appid" "570" }');
  fs.mkdirSync(dotaGameDir(library), { recursive: true });
  return path.join(dotaGameDir(library), 'cfg', 'gamestate_integration');
}

function writeAccount(steamRoot: string, accountId: string, dota: { launchOptions?: string } | undefined): void {
  const dotaEntry = dota === undefined ? '' : `"570" { ${dota.launchOptions === undefined ? '' : `"LaunchOptions" ${vdfString(dota.launchOptions)}`} }`;
  writeFile(
    path.join(steamRoot, 'userdata', accountId, 'config', 'localconfig.vdf'),
    `"UserLocalConfigStore" { "Software" { "Valve" { "Steam" { "Apps" { "440" { } ${dotaEntry} } } } } }`,
  );
}

function writeLoginUsers(steamRoot: string, mostRecentSteamId: string, otherSteamId: string): void {
  writeFile(
    path.join(steamRoot, 'config', 'loginusers.vdf'),
    `"users" { "${otherSteamId}" { "MostRecent" "0" } "${mostRecentSteamId}" { "MostRecent" "1" } }`,
  );
}

function writeLoginUserNames(steamRoot: string, accounts: Record<string, string>): void {
  const entries = Object.entries(accounts).map(([steamId, accountName]) => `"${steamId}" { "AccountName" ${vdfString(accountName)} }`);
  writeFile(path.join(steamRoot, 'config', 'loginusers.vdf'), `"users" { ${entries.join(' ')} }`);
}

function writeAutoLoginUser(steamRoot: string, accountName: string): void {
  writeFile(
    path.join(steamRoot, 'config', 'config.vdf'),
    `"InstallConfigStore" { "Software" { "Valve" { "Steam" { "AutoLoginUser" ${vdfString(accountName)} } } } }`,
  );
}

function macSteamRoot(home: string): string {
  return path.join(home, 'Library', 'Application Support', 'Steam');
}

function macWithDota(launchOptions: string): { home: string; host: Host; gsiDir: string } {
  const home = tempDir();
  const steamRoot = macSteamRoot(home);
  writeLibraryFolders(steamRoot, [steamRoot]);
  const gsiDir = installDota(steamRoot);
  writeAccount(steamRoot, '1001', { launchOptions });
  return { home, host: fakeHost(home), gsiDir };
}

function listTree(root: string): string[] {
  return fs.readdirSync(root, { recursive: true, encoding: 'utf8' }).sort();
}

function assertFound(status: SetupStatus, gsiDir: string): asserts status is Extract<SetupStatus, { kind: 'ready' | 'launch-option-missing' }> {
  assert.ok(status.kind === 'ready' || status.kind === 'launch-option-missing', `unexpected status ${status.kind}`);
  assert.equal(status.dota.gsiDir, gsiDir);
  assert.equal(status.configPath, path.join(gsiDir, GSI_CONFIG_FILE));
  assert.ok(fs.existsSync(status.configPath));
}

describe('runSetup', () => {
  test('finds Dota in a second macOS library listed in libraryfolders.vdf and writes the config', () => {
    const home = tempDir();
    const secondLibrary = tempDir();
    const steamRoot = macSteamRoot(home);
    writeLibraryFolders(steamRoot, [steamRoot, secondLibrary]);
    const gsiDir = installDota(secondLibrary);
    const host = fakeHost(home);

    const status = runSetup(host);

    assertFound(status, gsiDir);
    assert.equal(status.dota.libraryPath, secondLibrary);
    const config = parseVdf(fs.readFileSync(status.configPath, 'utf8'));
    const token = fs.readFileSync(path.join(appDataDir(host), 'gsi-token'), 'utf8');
    assert.equal(vdfGet(config, 'dota2-helper', 'uri'), 'http://127.0.0.1:38240/');
    assert.equal(vdfGet(config, 'dota2-helper', 'auth', 'token'), token);
    assert.match(token, /^[0-9a-f]{48}$/);
  });

  test('finds a Linux Flatpak Steam install', () => {
    const home = tempDir();
    const steamRoot = path.join(home, '.var', 'app', 'com.valvesoftware.Steam', '.local', 'share', 'Steam');
    const gsiDir = installDota(steamRoot);
    const host = fakeHost(home, { platform: 'linux' });

    const status = runSetup(host);

    assertFound(status, gsiDir);
    assert.ok(fs.existsSync(path.join(home, '.config', 'dota2-helper', 'gsi-token')));
  });

  test('finds Steam on win32 through the registry path and Program Files (x86)', () => {
    const registrySteam = tempDir();
    const otherDrive = tempDir();
    writeLibraryFolders(registrySteam, [registrySteam, otherDrive]);
    const registryGsiDir = installDota(otherDrive);
    const programFiles = tempDir();
    const programFilesGsiDir = installDota(path.join(programFiles, 'Steam'));
    const appData = tempDir();
    const env = { 'ProgramFiles(x86)': programFiles, APPDATA: appData };

    const viaRegistry = runSetup(
      fakeHost(tempDir(), { platform: 'win32', env, readWindowsSteamPath: () => registrySteam.replaceAll('\\', '/') }),
    );
    const viaProgramFiles = runSetup(fakeHost(tempDir(), { platform: 'win32', env }));

    assertFound(viaRegistry, registryGsiDir);
    assert.equal(viaRegistry.dota.steamRoot, registrySteam);
    assertFound(viaProgramFiles, programFilesGsiDir);
    assert.ok(fs.existsSync(path.join(appData, 'dota2-helper', 'gsi-token')));
  });

  test('on win32, treats registry and Program Files paths that differ only by case as one root', () => {
    const programFiles = tempDir();
    const steamRoot = path.join(programFiles, 'Steam');
    fs.mkdirSync(steamRoot, { recursive: true });
    const host = fakeHost(tempDir(), {
      platform: 'win32',
      env: { 'ProgramFiles(x86)': programFiles },
      readWindowsSteamPath: () => steamRoot.toUpperCase(),
    });

    assert.equal(findSteamRoots(host).length, 1);
  });

  test('reports dota-not-installed and writes nothing when Steam has no Dota', () => {
    const home = tempDir();
    const steamRoot = macSteamRoot(home);
    writeLibraryFolders(steamRoot, [steamRoot]);
    const host = fakeHost(home);
    const before = listTree(home);

    const status = runSetup(host);

    assert.deepEqual(status, { kind: 'dota-not-installed', steamRoots: [steamRoot] });
    assert.equal(fs.existsSync(appDataDir(host)), false);
    assert.deepEqual(listTree(home), before);
  });

  test('skips a library whose manifest exists but whose game folder is missing', () => {
    const home = tempDir();
    const steamRoot = macSteamRoot(home);
    writeFile(path.join(steamRoot, 'steamapps', 'appmanifest_570.acf'), '"AppState" { }');

    assert.equal(runSetup(fakeHost(home)).kind, 'dota-not-installed');
  });

  test('reports steam-not-found with the folders it searched', () => {
    const home = tempDir();

    const status = runSetup(fakeHost(home));

    assert.deepEqual(status, { kind: 'steam-not-found', searched: [macSteamRoot(home)] });
    assert.deepEqual(describeSetup(status).status, [['Steam', 'Not found'], ['Searched', macSteamRoot(home)]]);
  });

  test('running twice keeps the token and config bytes and reports no change', () => {
    const { host } = macWithDota('-gamestateintegration');
    const tokenPath = path.join(appDataDir(host), 'gsi-token');

    const first = runSetup(host);
    assert.equal(first.kind, 'ready');
    const firstToken = fs.readFileSync(tokenPath, 'utf8');
    const firstConfig = fs.readFileSync(first.configPath);

    const second = runSetup(host);
    assert.equal(second.kind, 'ready');

    assert.equal(first.configChanged, true);
    assert.equal(second.configChanged, false);
    assert.equal(fs.readFileSync(tokenPath, 'utf8'), firstToken);
    assert.deepEqual(fs.readFileSync(second.configPath), firstConfig);
  });

  test('asks Dota for at most one update a second by default, and a new rate rewrites the config', () => {
    const { host } = macWithDota('-gamestateintegration');

    const byDefault = runSetup(host);
    assert.ok(byDefault.kind === 'ready');
    assert.match(fs.readFileSync(byDefault.configPath, 'utf8'), /"throttle"\t"1\.0"/);

    const faster = runSetup(host, 0.5);
    assert.ok(faster.kind === 'ready');
    assert.equal(faster.configChanged, true);
    assert.match(fs.readFileSync(faster.configPath, 'utf8'), /"throttle"\t"0\.5"/);
  });

  test('rewrites a config file whose content differs', () => {
    const { host, gsiDir } = macWithDota('-gamestateintegration');
    writeFile(path.join(gsiDir, GSI_CONFIG_FILE), '"old" { }');

    const status = runSetup(host);

    assert.equal(status.kind, 'ready');
    assert.equal(status.configChanged, true);
    assert.notEqual(fs.readFileSync(status.configPath, 'utf8'), '"old" { }');
  });

  test('reports config-write-failed when the gsi folder cannot be created', () => {
    const home = tempDir();
    const steamRoot = macSteamRoot(home);
    installDota(steamRoot);
    writeFile(path.join(dotaGameDir(steamRoot), 'cfg'), 'not a folder');

    const status = runSetup(fakeHost(home));

    assert.equal(status.kind, 'config-write-failed');
    assert.ok(status.reason.length > 0);
  });

  test('a missing launch option shows in the status, and the steps say how to add it, with a restart only after a config change', () => {
    const { host } = macWithDota('-novid');
    const restart = (steps: string[]) => steps.some((step) => step.includes('restart'));

    const first = describeSetup(runSetup(host));
    const second = describeSetup(runSetup(host));

    assert.deepEqual(first.status.at(-1), ['Launch option', '-gamestateintegration is missing']);
    assert.equal(first.steps[1], 'Add -gamestateintegration to Launch Options.');
    assert.equal(restart(first.steps), true);
    assert.equal(restart(second.steps), false);
    assert.equal(second.steps.length, 3);
    assert.notEqual(second.note, undefined);
  });

  test('ready shows only status, plus a restart step after a config change', () => {
    const { host } = macWithDota('-gamestateintegration');

    const first = describeSetup(runSetup(host));
    const second = describeSetup(runSetup(host));

    assert.deepEqual(first.status.at(-1), ['Launch option', '-gamestateintegration is set']);
    assert.equal(first.steps.length, 1);
    assert.deepEqual(second.steps, []);
  });

  test('the log lists the status, then numbered steps under To do', () => {
    const report = { status: [['Dota 2', 'F:/games/steam']] as [string, string][], steps: ['First.', 'Second.'], note: 'Note.' };

    assert.deepEqual(setupLogLines(report), ['Dota 2: F:/games/steam', 'To do:', '  1. First.', '  2. Second.', 'Note.']);
    assert.deepEqual(setupLogLines({ ...report, steps: [], note: undefined }), ['Dota 2: F:/games/steam']);
  });
});

describe('launch options', () => {
  test('existing options plus the flag is ready, other options only is missing', () => {
    assert.equal(runSetup(macWithDota('-novid -gamestateintegration +fps_max 144').host).kind, 'ready');
    assert.equal(runSetup(macWithDota('-novid -gamestateintegrationx -console').host).kind, 'launch-option-missing');
  });

  test('checks only the most recent user from loginusers.vdf', () => {
    const steamRoot = tempDir();
    writeAccount(steamRoot, '39734273', { launchOptions: '-gamestateintegration' });
    writeAccount(steamRoot, '1', { launchOptions: '-novid' });

    writeLoginUsers(steamRoot, '76561198000000001', '76561197960265729');
    assert.deepEqual(checkLaunchOptions(steamRoot), [{ accountId: '39734273', hasGsiFlag: true }]);

    writeLoginUsers(steamRoot, '76561197960265729', '76561198000000001');
    assert.deepEqual(checkLaunchOptions(steamRoot), [{ accountId: '1', hasGsiFlag: false }]);
  });

  test('without loginusers.vdf, checks every account that has a Dota entry', () => {
    const steamRoot = tempDir();
    writeAccount(steamRoot, '1', { launchOptions: '-gamestateintegration' });
    writeAccount(steamRoot, '2', {});
    writeAccount(steamRoot, '3', undefined);

    const checks = checkLaunchOptions(steamRoot).sort((a, b) => a.accountId.localeCompare(b.accountId));

    assert.deepEqual(checks, [
      { accountId: '1', hasGsiFlag: true },
      { accountId: '2', hasGsiFlag: false },
    ]);
  });

  test('without a MostRecent flag, falls back to the AutoLoginUser account', () => {
    const steamRoot = tempDir();
    writeAccount(steamRoot, '39734273', { launchOptions: '-gamestateintegration' });
    writeAccount(steamRoot, '1', { launchOptions: '-novid' });
    writeLoginUserNames(steamRoot, { '76561198000000001': 'MainAccount', '76561197960265729': 'oldaccount' });
    writeAutoLoginUser(steamRoot, 'mainaccount');

    assert.deepEqual(checkLaunchOptions(steamRoot), [{ accountId: '39734273', hasGsiFlag: true }]);
  });

  test('is ready when any account with a Dota entry has the flag and the active one cannot be identified', () => {
    const home = tempDir();
    const steamRoot = macSteamRoot(home);
    writeLibraryFolders(steamRoot, [steamRoot]);
    const gsiDir = installDota(steamRoot);
    writeAccount(steamRoot, '116279350', { launchOptions: '-novid' });
    writeAccount(steamRoot, '198650310', { launchOptions: '-high -map dota -nohltv -novid -nojoy -novr -gamestateintegration' });
    writeAccount(steamRoot, '253476912', undefined);

    const status = runSetup(fakeHost(home));

    assertFound(status, gsiDir);
    assert.equal(status.kind, 'ready');
  });
});

describe('parseGsiRate', () => {
  test('uses 1 s when the variable is unset or empty, and accepts 0.1 to 10 seconds', () => {
    assert.deepEqual(parseGsiRate(undefined), { seconds: 1, warning: undefined });
    assert.deepEqual(parseGsiRate(' '), { seconds: 1, warning: undefined });
    assert.deepEqual(parseGsiRate('0.5'), { seconds: 0.5, warning: undefined });
    assert.deepEqual(parseGsiRate('10'), { seconds: 10, warning: undefined });
  });

  test('ignores a value outside 0.1 to 10 seconds and says so', () => {
    for (const value of ['abc', '0', '0.05', '11', '-1']) {
      const rate = parseGsiRate(value);
      assert.equal(rate.seconds, 1, value);
      assert.match(rate.warning ?? '', new RegExp(`^Ignored ${GSI_RATE_ENV}=".*"\\. Use a number of seconds from 0\\.1 to 10\\.`), value);
    }
  });
});
