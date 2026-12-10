import { isJsonObject } from '../gsi/snapshot.ts';
import { describeSetup, type SetupReport, type SetupStatus } from '../setup/setup.ts';

export const ONBOARDING_STEPS = ['find-dota', 'launch-option', 'stratz', 'phone'] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

const SKIPPABLE = ['launch-option', 'stratz', 'phone'] as const;
type SkippableStep = (typeof SKIPPABLE)[number];

// Only what the app cannot check again on its own is saved: skips, and whether Dota or a phone ever connected.
export type Progress = { dotaConnected: boolean; phoneConnected: boolean; skipped: SkippableStep[] };
export const NO_PROGRESS: Progress = { dotaConnected: false, phoneConnected: false, skipped: [] };

export type OnboardingAction = { kind: 'recheck' } | { kind: 'skip'; step: SkippableStep };

export type Onboarding = { step: OnboardingStep; report: SetupReport } | undefined;

const DOTA_FOUND: SetupStatus['kind'][] = ['config-write-failed', 'launch-option-missing', 'ready'];

export function currentOnboarding(options: { setup: SetupStatus; progress: Progress; stratzSaved: boolean; phoneReachable: boolean }): Onboarding {
  const { setup, progress, stratzSaved, phoneReachable } = options;
  const skipped = (step: SkippableStep) => progress.skipped.includes(step);
  const done: Record<OnboardingStep, boolean> = {
    'find-dota': DOTA_FOUND.includes(setup.kind),
    'launch-option': progress.dotaConnected || setup.kind === 'ready' || skipped('launch-option'),
    stratz: stratzSaved || skipped('stratz'),
    phone: !phoneReachable || progress.phoneConnected || skipped('phone'),
  };
  const step = ONBOARDING_STEPS.find((candidate) => !done[candidate]);
  return step === undefined ? undefined : { step, report: describeSetup(setup) };
}

export function parseProgress(raw: unknown): Progress {
  if (!isJsonObject(raw)) return NO_PROGRESS;
  const skipped = Array.isArray(raw.skipped) ? SKIPPABLE.filter((step) => (raw.skipped as unknown[]).includes(step)) : [];
  return { dotaConnected: raw.dotaConnected === true, phoneConnected: raw.phoneConnected === true, skipped };
}

export function parseOnboardingAction(raw: unknown): OnboardingAction | undefined {
  if (!isJsonObject(raw)) return undefined;
  if (raw.kind === 'recheck') return { kind: 'recheck' };
  const step = SKIPPABLE.find((candidate) => candidate === raw.step);
  return raw.kind === 'skip' && step !== undefined ? { kind: 'skip', step } : undefined;
}

export function skipStep(progress: Progress, step: SkippableStep): Progress {
  return progress.skipped.includes(step) ? progress : { ...progress, skipped: [...progress.skipped, step] };
}
