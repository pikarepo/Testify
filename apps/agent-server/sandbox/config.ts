/**
 * Sandbox configuration for untrusted job workers.
 *
 * Backends, in order of preference:
 *   bwrap        – bubblewrap user namespaces: read-only root, writable
 *                  workspace only, no network. Works unprivileged.
 *   systemd-run  – transient unit with ProtectSystem=strict, ReadWritePaths,
 *                  MemoryMax, CPUQuota, TasksMax, seccomp filter. Requires the
 *                  unit to be allowed to talk to the system manager, so it is
 *                  opt-in rather than auto-detected.
 *   direct       – development fallback. Filesystem isolation is NOT enforced;
 *                  only the timeout and output caps apply. Logged loudly.
 */
export type SandboxBackend = 'bwrap' | 'systemd-run' | 'direct';

export interface SandboxConfig {
  backend: SandboxBackend;
  /** Hard RSS ceiling for a worker (systemd backend). */
  memoryMaxMb: number;
  /** CPU quota percentage of one core (systemd backend). */
  cpuPercent: number;
  /** Maximum concurrent threads/processes in the unit (systemd backend). */
  tasksMax: number;
  /** Wall-clock limit for one worker attempt, enforced by every backend. */
  timeoutMs: number;
}

const DEFAULTS = {
  memoryMaxMb: 512,
  cpuPercent: 50,
  tasksMax: 64,
  timeoutMs: 180_000,
};

function positiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : fallback;
}

function available(binary: string): boolean {
  try {
    return Boolean(Bun.which(binary));
  } catch {
    return false;
  }
}

/**
 * `auto` prefers bwrap. systemd-run is never selected automatically: without
 * privileges it fails at spawn time, and a silent fallback would look like a
 * sandbox that is not there.
 */
export function detectSandboxBackend(
  env: Record<string, string | undefined> = process.env,
): SandboxBackend {
  const requested = (env.AGENT_SANDBOX_BACKEND ?? 'auto').trim().toLowerCase();

  if (requested === 'direct' || requested === 'bwrap' || requested === 'systemd-run') {
    return requested;
  }
  if (requested !== 'auto' && requested !== '') {
    throw new Error(
      `Unknown AGENT_SANDBOX_BACKEND "${requested}". Use auto, bwrap, systemd-run or direct.`,
    );
  }
  if (available('bwrap')) return 'bwrap';
  return 'direct';
}

export function resolveSandboxConfig(
  env: Record<string, string | undefined> = process.env,
): SandboxConfig {
  return {
    backend: detectSandboxBackend(env),
    memoryMaxMb: positiveInt(env.AGENT_SANDBOX_MEMORY_MB, DEFAULTS.memoryMaxMb),
    cpuPercent: Math.min(400, positiveInt(env.AGENT_SANDBOX_CPU_PERCENT, DEFAULTS.cpuPercent)),
    tasksMax: positiveInt(env.AGENT_SANDBOX_TASKS_MAX, DEFAULTS.tasksMax),
    timeoutMs: positiveInt(env.AGENT_SANDBOX_TIMEOUT_MS, DEFAULTS.timeoutMs),
  };
}
