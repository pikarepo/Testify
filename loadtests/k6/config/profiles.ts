import type {
  ConstantArrivalRateScenario,
  ConstantVUsScenario,
  RampingVUsScenario,
  Scenario,
} from 'k6/options';

/**
 * Load profiles and scenario construction.
 *
 * `PROFILE` selects the shape (smoke/load/stress/spike/soak/rate-limit) and
 * `JOURNEY` selects the traffic mix. Keeping the two orthogonal means the same
 * journey can be smoke-tested in CI and soaked for half an hour on staging.
 */

export type ProfileName =
  | 'smoke'
  | 'load'
  | 'stress'
  | 'spike'
  | 'soak'
  | 'capacity'
  | 'rate-limit';
export type JourneyName = 'public' | 'guest' | 'student' | 'admin' | 'web' | 'rate-limit';
export type JourneySelection = JourneyName | 'mixed';

type Profile = ConstantVUsScenario | RampingVUsScenario | ConstantArrivalRateScenario;

/** Exec names must match the exports in the entrypoint (main.ts). */
const JOURNEY_EXEC: Record<JourneyName, string> = {
  public: 'publicJourney',
  guest: 'guestJourney',
  student: 'studentJourney',
  admin: 'adminJourney',
  web: 'webJourney',
  'rate-limit': 'rateLimitJourney',
};

/**
 * A realistic blend of the app's traffic. Guests dominate because the catalog
 * is public; signed-in students and admins are a minority of real sessions.
 */
const MIX_WEIGHTS: Record<JourneyName, number> = {
  public: 0.15,
  guest: 0.4,
  student: 0.3,
  admin: 0.05,
  web: 0.1,
  'rate-limit': 0,
};

const MIXED_JOURNEYS: JourneyName[] = ['public', 'guest', 'student', 'admin', 'web'];

function int(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : fallback;
}

/** k6 injects `__ENV`; the guard keeps this module importable from Bun (tests). */
const ENV: Record<string, string | undefined> = typeof __ENV !== 'undefined' ? __ENV : {};

/**
 * Hard ceiling on concurrency. A typo in TARGET_VUS must not be able to pin a
 * VPS's CPU or exhaust the database connection pool.
 */
const MAX_VUS_CEILING = int(ENV.MAX_VUS_CEILING, 200);

function assertCeiling(value: number, label: string): number {
  if (value > MAX_VUS_CEILING) {
    throw new Error(
      `${label}=${value} exceeds MAX_VUS_CEILING=${MAX_VUS_CEILING}. ` +
        'Raise MAX_VUS_CEILING deliberately if the generator and target can take it.',
    );
  }
  return value;
}

const targetVus = assertCeiling(int(ENV.TARGET_VUS, 10), 'TARGET_VUS');
const duration = ENV.DURATION;

/**
 * Capacity search: climb in fixed steps and hold at each one long enough for
 * percentiles to stabilise. The first step that breaks a threshold is the
 * usable ceiling for this target and hardware.
 */
const CAPACITY_STEPS = (ENV.CAPACITY_STEPS || '5,10,20,40,80')
  .split(',')
  .map((value) => Number(value.trim()))
  .filter((value) => Number.isFinite(value) && value > 0)
  .map((value) => assertCeiling(value, 'CAPACITY_STEPS'));
const CAPACITY_HOLD = ENV.CAPACITY_STEP_HOLD || '2m';

function capacityStages(): Array<{ duration: string; target: number }> {
  const stages: Array<{ duration: string; target: number }> = [];
  for (const step of CAPACITY_STEPS) {
    stages.push({ duration: '30s', target: step });
    stages.push({ duration: CAPACITY_HOLD, target: step });
  }
  stages.push({ duration: '30s', target: 0 });
  return stages;
}

const PROFILES: Record<ProfileName, Profile> = {
  smoke: { executor: 'constant-vus', vus: 1, duration: duration || '30s' },
  load: {
    executor: 'ramping-vus',
    startVUs: 0,
    stages: [
      { duration: '1m', target: targetVus },
      { duration: '5m', target: targetVus },
      { duration: '30s', target: 0 },
    ],
    gracefulRampDown: '30s',
  },
  stress: {
    executor: 'ramping-vus',
    startVUs: 0,
    stages: [
      { duration: '2m', target: Math.max(1, targetVus * 2) },
      { duration: '3m', target: Math.max(1, targetVus * 2) },
      { duration: '2m', target: Math.max(1, targetVus * 4) },
      { duration: '2m', target: 0 },
    ],
    gracefulRampDown: '30s',
  },
  spike: {
    executor: 'ramping-vus',
    startVUs: 1,
    stages: [
      { duration: '10s', target: Math.max(1, targetVus * 3) },
      { duration: '1m', target: Math.max(1, targetVus * 3) },
      { duration: '10s', target: 1 },
      { duration: '1m', target: 1 },
      { duration: '10s', target: 0 },
    ],
  },
  soak: {
    executor: 'constant-vus',
    vus: Math.max(1, Math.round(targetVus / 2)),
    duration: duration || '30m',
  },
  capacity: {
    executor: 'ramping-vus',
    startVUs: 0,
    stages: capacityStages(),
    gracefulRampDown: '30s',
  },
  /**
   * Deliberately exceeds the API bucket so the limiter's 429 + Retry-After
   * behaviour is exercised. Run with RATE_LIMIT_MODE=on (the default).
   */
  'rate-limit': {
    executor: 'constant-arrival-rate',
    rate: int(ENV.RATE, 20),
    timeUnit: '1s',
    duration: duration || '45s',
    preAllocatedVUs: assertCeiling(int(ENV.PREALLOCATED_VUS, 20), 'PREALLOCATED_VUS'),
    maxVUs: assertCeiling(int(ENV.MAX_VUS, 100), 'MAX_VUS'),
  },
};

const KNOWN_PROFILES = Object.keys(PROFILES);
const KNOWN_JOURNEYS = Object.keys(JOURNEY_EXEC);

function scale(value: number, weight: number): number {
  return Math.max(1, Math.round(value * weight));
}

/** Shrink a profile to its share of the traffic mix without changing its shape. */
function scaleProfile(profile: Profile, weight: number): Profile {
  if (profile.executor === 'ramping-vus') {
    return {
      ...profile,
      stages: (profile.stages ?? []).map((stage) => ({
        ...stage,
        target: scale(stage.target, weight),
      })),
    };
  }

  if (profile.executor === 'constant-vus') {
    return { ...profile, vus: scale(profile.vus ?? 1, weight) };
  }

  return profile;
}

export function resolveProfile(value: string | undefined): ProfileName {
  const profile = (value || 'smoke') as ProfileName;
  if (!KNOWN_PROFILES.includes(profile)) {
    throw new Error(`Unknown PROFILE "${profile}". Use one of: ${KNOWN_PROFILES.join(', ')}.`);
  }
  return profile;
}

export function resolveJourney(value: string | undefined, profile: ProfileName): JourneySelection {
  // The arrival-rate profile only makes sense against a rate-limited endpoint.
  if (profile === 'rate-limit') return 'rate-limit';

  const journey = (value || 'mixed') as JourneySelection;
  if (journey !== 'mixed' && !KNOWN_JOURNEYS.includes(journey)) {
    throw new Error(`Unknown JOURNEY "${journey}". Use one of: ${KNOWN_JOURNEYS.join(', ')}.`);
  }
  return journey;
}

export function buildScenarios(
  journey: JourneySelection,
  profile: ProfileName,
): Record<string, Scenario> {
  const base = PROFILES[profile];

  if (journey !== 'mixed') {
    return {
      [journey]: {
        ...base,
        exec: JOURNEY_EXEC[journey],
        tags: { journey },
      } as Scenario,
    };
  }

  const scenarios: Record<string, Scenario> = {};
  for (const name of MIXED_JOURNEYS) {
    scenarios[name] = {
      ...scaleProfile(base, MIX_WEIGHTS[name]),
      exec: JOURNEY_EXEC[name],
      tags: { journey: name },
    } as Scenario;
  }

  return scenarios;
}
