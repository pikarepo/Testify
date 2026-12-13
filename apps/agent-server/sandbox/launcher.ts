import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import type { SandboxBackend, SandboxConfig } from './config';

const MAX_CAPTURE_CHARS = 64 * 1024;

export interface SandboxJob {
  workspaceDir: string;
  /** argv; the worker entrypoint is a Bun script. */
  command: string[];
  env: Record<string, string>;
  timeoutMs?: number;
}

export interface SandboxResult {
  backend: SandboxBackend;
  exitCode: number | null;
  signal: string | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  durationMs: number;
}

/** bwrap argv: read-only root, writable workspace, private /tmp, no network. */
export function bwrapArgs(input: {
  workspaceDir: string;
  command: string[];
  env: Record<string, string>;
}): string[] {
  const args = [
    '--unshare-all',
    '--die-with-parent',
    '--new-session',
    '--cap-drop',
    'ALL',
    '--ro-bind',
    '/',
    '/',
    // Private /tmp first: mounting it later would shadow a workspace that
    // lives under /tmp (tests and some deploys do).
    '--tmpfs',
    '/tmp',
    '--bind',
    input.workspaceDir,
    input.workspaceDir,
    '--proc',
    '/proc',
    '--dev',
    '/dev',
    '--chdir',
    input.workspaceDir,
  ];
  for (const [key, value] of Object.entries(input.env)) {
    args.push('--setenv', key, value);
  }
  args.push('--', ...input.command);
  return args;
}

/** systemd-run argv for a transient, hardened unit. */
export function systemdRunArgs(input: {
  unitName: string;
  workspaceDir: string;
  command: string[];
  env: Record<string, string>;
  config: Pick<SandboxConfig, 'memoryMaxMb' | 'cpuPercent' | 'tasksMax' | 'timeoutMs'>;
}): string[] {
  const properties = [
    'ProtectSystem=strict',
    'ProtectHome=true',
    'PrivateTmp=true',
    'PrivateDevices=true',
    'NoNewPrivileges=true',
    `ReadWritePaths=${input.workspaceDir}`,
    `MemoryMax=${input.config.memoryMaxMb}M`,
    `CPUQuota=${input.config.cpuPercent}%`,
    `TasksMax=${input.config.tasksMax}`,
    'RestrictAddressFamilies=AF_UNIX',
    'SystemCallFilter=@system-service',
    'TimeoutStartSec=0',
  ];

  const args = [
    '--quiet',
    '--collect',
    '--wait',
    '--pipe',
    `--unit=${input.unitName}`,
    '--description=Agent worker sandbox',
    `--working-directory=${input.workspaceDir}`,
  ];
  for (const property of properties) args.push(`--property=${property}`);
  for (const [key, value] of Object.entries(input.env)) {
    args.push(`--setenv=${key}=${value}`);
  }
  args.push('--', ...input.command);
  return args;
}

/**
 * Launches one job worker under the configured backend. The wall-clock timeout
 * is enforced here for every backend so a hung worker cannot hold a slot
 * forever, and captured output is capped so a noisy worker cannot exhaust the
 * supervisor's memory.
 */
export class SandboxLauncher {
  constructor(private readonly config: SandboxConfig) {}

  get backend(): SandboxBackend {
    return this.config.backend;
  }

  async run(job: SandboxJob, abortSignal?: AbortSignal): Promise<SandboxResult> {
    const timeoutMs = job.timeoutMs ?? this.config.timeoutMs;
    const startedAt = Date.now();

    const { command, args, cwd } = this.argv(job);
    const child = spawn(command, args, {
      cwd,
      env: { ...process.env, ...job.env },
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: true,
    });

    let stdout = '';
    let stderr = '';
    let timedOut = false;

    const capture = (current: string, chunk: Buffer): string => {
      if (current.length >= MAX_CAPTURE_CHARS) return current;
      return (current + chunk.toString('utf8')).slice(0, MAX_CAPTURE_CHARS);
    };
    child.stdout?.on('data', (chunk: Buffer) => {
      stdout = capture(stdout, chunk);
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      stderr = capture(stderr, chunk);
    });

    const timer = setTimeout(() => {
      timedOut = true;
      killTree(child.pid);
    }, timeoutMs);
    timer.unref?.();

    // Cancellation kills the whole sandbox group; no orphaned workers.
    const onAbort = () => killTree(child.pid);
    if (abortSignal) {
      if (abortSignal.aborted) onAbort();
      else abortSignal.addEventListener('abort', onAbort, { once: true });
    }

    const { exitCode, signal } = await new Promise<{
      exitCode: number | null;
      signal: string | null;
    }>((resolve) => {
      child.once('error', (error) => {
        stderr = `${stderr}\nspawn error: ${error.message}`.slice(0, MAX_CAPTURE_CHARS);
        resolve({ exitCode: null, signal: null });
      });
      child.once('close', (code, closeSignal) => resolve({ exitCode: code, signal: closeSignal }));
    });
    clearTimeout(timer);
    abortSignal?.removeEventListener('abort', onAbort);

    return {
      backend: this.config.backend,
      exitCode,
      signal,
      stdout,
      stderr,
      timedOut,
      durationMs: Date.now() - startedAt,
    };
  }

  private argv(job: SandboxJob): { command: string; args: string[]; cwd: string } {
    switch (this.config.backend) {
      case 'bwrap':
        return { command: 'bwrap', args: bwrapArgs(job), cwd: job.workspaceDir };
      case 'systemd-run':
        return {
          command: 'systemd-run',
          args: systemdRunArgs({
            unitName: `agent-job-${randomBytes(6).toString('hex')}`,
            workspaceDir: job.workspaceDir,
            command: job.command,
            env: job.env,
            config: this.config,
          }),
          cwd: job.workspaceDir,
        };
      default: // 'direct' and any future backend fall through to a plain spawn.
        return {
          command: job.command[0] as string,
          args: job.command.slice(1),
          cwd: job.workspaceDir,
        };
    }
  }
}

function killTree(pid: number | undefined): void {
  if (!pid) return;
  try {
    // Negative pid targets the process group created by `detached: true`, so
    // bwrap/systemd-run wrappers die with their children.
    process.kill(-pid, 'SIGKILL');
  } catch {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      // Already gone.
    }
  }
}
