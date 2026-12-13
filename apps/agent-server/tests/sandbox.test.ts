import { describe, expect, test } from 'bun:test';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { detectSandboxBackend, resolveSandboxConfig } from '../sandbox/config';
import { bwrapArgs, SandboxLauncher, systemdRunArgs } from '../sandbox/launcher';

const baseConfig = {
  backend: 'direct' as const,
  memoryMaxMb: 512,
  cpuPercent: 50,
  tasksMax: 64,
  timeoutMs: 5_000,
};

describe('sandbox configuration', () => {
  test('resolves limits from the environment', () => {
    const config = resolveSandboxConfig({
      AGENT_SANDBOX_BACKEND: 'bwrap',
      AGENT_SANDBOX_MEMORY_MB: '256',
      AGENT_SANDBOX_CPU_PERCENT: '75',
      AGENT_SANDBOX_TASKS_MAX: '16',
      AGENT_SANDBOX_TIMEOUT_MS: '2000',
    });
    expect(config).toEqual({
      backend: 'bwrap',
      memoryMaxMb: 256,
      cpuPercent: 75,
      tasksMax: 16,
      timeoutMs: 2000,
    });
  });

  test('rejects an unknown backend instead of silently falling back', () => {
    expect(() => detectSandboxBackend({ AGENT_SANDBOX_BACKEND: 'firejail' })).toThrow(
      'Unknown AGENT_SANDBOX_BACKEND',
    );
  });
});

describe('sandbox argv', () => {
  const workspace = '/var/lib/agent-server/workspaces/agent-1/job-1';

  test('bwrap makes the root read-only and only the workspace writable', () => {
    const args = bwrapArgs({
      workspaceDir: workspace,
      command: ['bun', 'worker.ts'],
      env: { AGENT_WORKER_TOKEN: 'x' },
    });
    const joined = args.join(' ');
    expect(joined).toContain('--unshare-all');
    expect(joined).toContain('--ro-bind / /');
    expect(joined).toContain(`--bind ${workspace} ${workspace}`);
    expect(joined).toContain('--tmpfs /tmp');
    expect(joined).toContain('--cap-drop ALL');
    expect(joined).toContain(`--chdir ${workspace}`);
    expect(args.at(-1)).toBe('worker.ts');
  });

  test('systemd-run carries the hardening and resource properties', () => {
    const args = systemdRunArgs({
      unitName: 'agent-job-test',
      workspaceDir: workspace,
      command: ['bun', 'worker.ts'],
      env: { AGENT_WORKER_TOKEN: 'x' },
      config: baseConfig,
    });
    const joined = args.join('\n');
    expect(joined).toContain('ProtectSystem=strict');
    expect(joined).toContain('ProtectHome=true');
    expect(joined).toContain('NoNewPrivileges=true');
    expect(joined).toContain(`ReadWritePaths=${workspace}`);
    expect(joined).toContain('MemoryMax=512M');
    expect(joined).toContain('CPUQuota=50%');
    expect(joined).toContain('TasksMax=64');
    expect(joined).toContain('RestrictAddressFamilies=AF_UNIX');
    expect(joined).toContain('SystemCallFilter=@system-service');
    expect(joined).toContain('--wait');
  });
});

describe('direct sandbox launcher', () => {
  test('runs a worker in its workspace and captures output', async () => {
    const root = mkdtempSync(join(tmpdir(), 'sandbox-test-'));
    try {
      const launcher = new SandboxLauncher(baseConfig);
      const result = await launcher.run({
        workspaceDir: root,
        command: [
          process.execPath,
          '-e',
          "require('fs').writeFileSync('out.txt','hello'); console.log('done')",
        ],
        env: {},
      });
      expect(result.exitCode).toBe(0);
      expect(result.stdout).toContain('done');
      expect(result.timedOut).toBe(false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test('kills a worker that exceeds its timeout', async () => {
    const root = mkdtempSync(join(tmpdir(), 'sandbox-timeout-'));
    try {
      const launcher = new SandboxLauncher({ ...baseConfig, timeoutMs: 200 });
      const startedAt = Date.now();
      const result = await launcher.run({
        workspaceDir: root,
        command: [process.execPath, '-e', 'setTimeout(() => {}, 30000)'],
        env: {},
      });
      expect(result.timedOut).toBe(true);
      expect(Date.now() - startedAt).toBeLessThan(10_000);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test('an aborted job kills its worker', async () => {
    const root = mkdtempSync(join(tmpdir(), 'sandbox-abort-'));
    try {
      const launcher = new SandboxLauncher({ ...baseConfig, timeoutMs: 30_000 });
      const controller = new AbortController();
      const running = launcher.run(
        {
          workspaceDir: root,
          command: [process.execPath, '-e', 'setTimeout(() => {}, 30000)'],
          env: {},
        },
        controller.signal,
      );
      setTimeout(() => controller.abort(), 150);
      const result = await running;
      expect(result.timedOut).toBe(false);
      expect(result.exitCode === 0).toBe(false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

const hasBwrap = Boolean(Bun.which('bwrap'));

describe('bwrap isolation', () => {
  test.skipIf(!hasBwrap)('a worker runs inside the sandbox and writes its workspace', async () => {
    const root = mkdtempSync(join(tmpdir(), 'sandbox-bwrap-ok-'));
    try {
      const launcher = new SandboxLauncher({ ...baseConfig, backend: 'bwrap' });
      const result = await launcher.run({
        workspaceDir: root,
        command: [
          process.execPath,
          '-e',
          "require('fs').writeFileSync('inside.txt','ok'); console.log('sandboxed')",
        ],
        env: {},
      });
      expect(result.stderr).toBe('');
      expect(result.exitCode).toBe(0);
      expect(result.stdout).toContain('sandboxed');
      expect(Bun.file(join(root, 'inside.txt')).size).toBeGreaterThan(0);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test.skipIf(!hasBwrap)('a worker cannot write outside its workspace', async () => {
    const root = mkdtempSync(join(tmpdir(), 'sandbox-bwrap-'));
    const workspace = join(root, 'workspace');
    const { mkdirSync } = await import('node:fs');
    mkdirSync(workspace, { recursive: true });
    const escapeTarget = join(root, 'escaped.txt');
    writeFileSync(join(workspace, 'seed.txt'), 'seed');

    try {
      const launcher = new SandboxLauncher({ ...baseConfig, backend: 'bwrap' });
      const result = await launcher.run({
        workspaceDir: workspace,
        command: [
          process.execPath,
          '-e',
          `require('fs').writeFileSync(${JSON.stringify(escapeTarget)}, 'escaped')`,
        ],
        env: {},
      });
      // The write may land in the sandbox's private /tmp or fail outright; what
      // matters is that it never reaches the host filesystem.
      expect(existsSync(escapeTarget)).toBe(false);
      expect(result.exitCode === 0 || result.exitCode === null).toBe(true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
