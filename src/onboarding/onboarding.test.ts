import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { DotaInstall } from '../setup/steam.ts';
import type { SetupStatus } from '../setup/setup.ts';
import { currentOnboarding, NO_PROGRESS, parseOnboardingAction, parseProgress, skipStep, type Progress } from './onboarding.ts';

const DOTA: DotaInstall = { steamRoot: '/steam', libraryPath: '/steam', gsiDir: '/steam/gsi' };
const STEAM_NOT_FOUND: SetupStatus = { kind: 'steam-not-found', searched: ['/steam'] };
const LAUNCH_OPTION_MISSING: SetupStatus = { kind: 'launch-option-missing', dota: DOTA, configPath: '/cfg', configChanged: false };
const READY: SetupStatus = { kind: 'ready', dota: DOTA, configPath: '/cfg', configChanged: false };

const run = (setup: SetupStatus, progress: Progress = NO_PROGRESS, stratzSaved = false, phoneReachable = true) =>
  currentOnboarding({ setup, progress, stratzSaved, phoneReachable });

describe('currentOnboarding', () => {
  test('starts at find-dota while Dota is not found', () => {
    assert.equal(run(STEAM_NOT_FOUND)?.step, 'find-dota');
  });

  test('moves to launch-option once Dota is found, even if the launch option is still missing', () => {
    assert.equal(run(LAUNCH_OPTION_MISSING)?.step, 'launch-option');
  });

  test('launch-option is done once Dota has sent an update, whatever the setup check says', () => {
    const progress = { ...NO_PROGRESS, dotaConnected: true };
    assert.equal(run(LAUNCH_OPTION_MISSING, progress, true, false)?.step, undefined);
  });

  test('launch-option is done once ready, without needing a GSI post yet', () => {
    assert.notEqual(run(READY)?.step, 'launch-option');
  });

  test('moves to stratz once Dota is ready, then to phone once a token is saved', () => {
    assert.equal(run(READY)?.step, 'stratz');
    assert.equal(run(READY, NO_PROGRESS, true)?.step, 'phone');
  });

  test('skips stratz when there is no network address for the phone', () => {
    assert.equal(run(READY, NO_PROGRESS, false, false)?.step, 'stratz');
  });

  test('phone is done once a phone has connected, or there is nothing to connect to', () => {
    assert.equal(run(READY, NO_PROGRESS, true, true)?.step, 'phone');
    assert.equal(run(READY, { ...NO_PROGRESS, phoneConnected: true }, true, true)?.step, undefined);
    assert.equal(run(READY, NO_PROGRESS, true, false)?.step, undefined);
  });

  test('a skipped step is done, so onboarding ends once every remaining step is skipped', () => {
    const progress: Progress = { ...NO_PROGRESS, skipped: ['stratz', 'phone'] };
    assert.equal(run(READY, progress)?.step, undefined);
  });

  test('ends once every step is done or skipped', () => {
    const progress = { dotaConnected: true, phoneConnected: true, skipped: [] };
    assert.equal(run(READY, progress, true), undefined);
  });

  test('carries the setup report for the active step', () => {
    const onboarding = run(STEAM_NOT_FOUND);
    assert.deepEqual(onboarding?.report.status, [['Steam', 'Not found'], ['Searched', '/steam']]);
  });
});

describe('parseProgress', () => {
  test('reads a saved progress file back', () => {
    const saved: Progress = { dotaConnected: true, phoneConnected: false, skipped: ['stratz'] };
    assert.deepEqual(parseProgress(JSON.parse(JSON.stringify(saved))), saved);
  });

  test('falls back to no progress for anything else', () => {
    assert.deepEqual(parseProgress(undefined), NO_PROGRESS);
    assert.deepEqual(parseProgress({}), NO_PROGRESS);
    assert.deepEqual(parseProgress({ skipped: ['find-dota', 'not-a-step', 'stratz'] }), { ...NO_PROGRESS, skipped: ['stratz'] });
  });
});

describe('parseOnboardingAction', () => {
  test('reads a recheck action', () => {
    assert.deepEqual(parseOnboardingAction({ kind: 'recheck' }), { kind: 'recheck' });
  });

  test('reads a skip action for a skippable step only', () => {
    assert.deepEqual(parseOnboardingAction({ kind: 'skip', step: 'stratz' }), { kind: 'skip', step: 'stratz' });
    assert.equal(parseOnboardingAction({ kind: 'skip', step: 'find-dota' }), undefined);
    assert.equal(parseOnboardingAction({ kind: 'skip', step: 'not-a-step' }), undefined);
  });

  test('rejects anything else', () => {
    assert.equal(parseOnboardingAction(undefined), undefined);
    assert.equal(parseOnboardingAction({ kind: 'other' }), undefined);
  });
});

describe('skipStep', () => {
  test('adds the step once, without duplicates', () => {
    const once = skipStep(NO_PROGRESS, 'stratz');
    assert.deepEqual(once.skipped, ['stratz']);
    assert.deepEqual(skipStep(once, 'stratz').skipped, ['stratz']);
  });
});
