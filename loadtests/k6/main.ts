import http from 'k6/http';
import { envConfig } from './config/environments.ts';
import { buildOptions } from './config/options.ts';
import { resolveJourney, resolveProfile } from './config/profiles.ts';
import { adminJourney } from './journeys/admin.ts';
import { guestJourney } from './journeys/guest.ts';
import { publicJourney } from './journeys/public.ts';
import { rateLimitJourney } from './journeys/rate-limit.ts';
import { studentJourney } from './journeys/student.ts';
import { webJourney } from './journeys/web.ts';
import type { Dataset } from './lib/dataset.ts';
import { dataset, setDataset } from './lib/dataset.ts';
import { handleSummary } from './lib/summary.ts';

/**
 * k6 entrypoint (TypeScript, k6 >= 1.4 native TS support).
 *
 * `open()` is an init-context primitive whose relative-path base has changed
 * between k6 versions. run.sh passes an absolute DATA_FILE, and the fallback
 * paths are entrypoint-relative, so the bundle location never matters.
 */
function loadDataset(): Dataset {
  const explicit = (__ENV.DATA_FILE || '').trim();
  const candidates = explicit
    ? [explicit, './data/local.example.json']
    : ['./data/local.json', './data/local.example.json'];

  for (const path of candidates) {
    try {
      const parsed = JSON.parse(open(path)) as Dataset;
      if (path.endsWith('example.json') && !explicit) {
        console.warn(
          '[k6] data/local.json not found; using placeholder ids. ' +
            'Run `bun run load:provision` before authenticated journeys.',
        );
      }
      return parsed;
    } catch {
      // Try the next candidate.
    }
  }

  throw new Error(
    'Could not read the k6 dataset (data/local.json or data/local.example.json). ' +
      'Run k6 from loadtests/k6 or use scripts/run.sh.',
  );
}

setDataset(loadDataset());

/** Journeys that create attempts (and therefore rows) on the target. */
const WRITE_JOURNEYS = new Set(['student', 'mixed']);

/**
 * Pre-flight safety gate. Runs once before any VU starts and aborts the whole
 * test when a dataset provisioned for one environment is pointed at another.
 * That is the failure mode that would otherwise write attempts into the wrong
 * database.
 */
export function setup(): void {
  const profile = resolveProfile(__ENV.PROFILE);
  const journey = resolveJourney(__ENV.JOURNEY, profile);
  const writes = WRITE_JOURNEYS.has(journey);

  console.log(
    `[k6] target=${envConfig.apiBaseUrl} profile=${profile} journey=${journey} ` +
      `readOnly=${envConfig.readOnly} limits=${envConfig.rateLimitsEnforced ? 'on' : 'off'} ` +
      `productionLike=${envConfig.productionLike}`,
  );

  if (envConfig.productionLike) {
    console.warn(
      `[k6] target looks like PRODUCTION (${envConfig.apiBaseUrl}). ` +
        'Read journeys still consume the global rate-limit budget; prefer staging.',
    );
  }

  // Fail before any VU starts, not after thousands of blocked requests.
  if (envConfig.readOnly && writes) {
    throw new Error(
      'READ_ONLY=true cannot run the student or mixed journey (both write attempts). ' +
        'Use JOURNEY=guest, public, admin or web for read-only runs.',
    );
  }

  if (journey === 'mixed' && !envConfig.allowWrites) {
    throw new Error(
      'Refusing mixed traffic: it includes the student write journey. ' +
        'Use JOURNEY=guest or JOURNEY=public for read-only runs against a production-like target.',
    );
  }

  // Cheap liveness probe so a wrong URL fails in seconds with a clear message.
  const health = http.get(`${envConfig.apiBaseUrl}/health`, {
    tags: { name: 'setup-health' },
    timeout: '10s',
  });
  if (health.status !== 200) {
    throw new Error(`Target ${envConfig.apiBaseUrl}/health returned ${health.status}. Aborting.`);
  }

  if (!writes) return;

  const provisionedFor = (dataset().meta.target || '').trim();
  if (
    provisionedFor &&
    provisionedFor !== envConfig.apiBaseUrl &&
    __ENV.ALLOW_TARGET_MISMATCH !== 'true'
  ) {
    throw new Error(
      `Refusing to write: the dataset was provisioned for ${provisionedFor}, ` +
        `but this run targets ${envConfig.apiBaseUrl}. Re-run \`bun run load:provision\` ` +
        'against this target, or set ALLOW_TARGET_MISMATCH=true if you accept the data impact.',
    );
  }
}

export const options = buildOptions();

export {
  adminJourney,
  guestJourney,
  handleSummary,
  publicJourney,
  rateLimitJourney,
  studentJourney,
  webJourney,
};

/**
 * Every scenario declares `exec`, so this is only a fallback for the rare case
 * of running the file without a PROFILE/JOURNEY.
 */
export default function fallback(): void {
  guestJourney();
}
