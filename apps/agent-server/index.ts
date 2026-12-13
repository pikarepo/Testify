/**
 * Agent Server entrypoint.
 *
 * Deployed separately from the Main Server (own OS user, own directory, own
 * env). Binds loopback only and talks to Main over an authenticated WebSocket.
 */
import { join } from 'node:path';
import { createProviderRegistry } from './providers';
import { resolveSandboxConfig } from './sandbox/config';
import { startSupervisor } from './supervisor';

const token = process.env.AGENT_BRIDGE_TOKEN ?? '';
if (!token) {
  console.error('[agent-server] AGENT_BRIDGE_TOKEN is required; refusing to start.');
  process.exit(1);
}

const workspaceRoot =
  process.env.AGENT_WORKSPACE_ROOT ?? join(import.meta.dir, '..', '.agent-workspaces');

const sandbox = resolveSandboxConfig();
if (sandbox.backend === 'direct') {
  console.warn(
    '[agent-server] WARNING: sandbox backend is "direct" — worker filesystem/network isolation is NOT enforced. Install bubblewrap or set AGENT_SANDBOX_BACKEND=systemd-run in production.',
  );
}

const started = startSupervisor({
  port: Number(process.env.AGENT_SERVER_PORT ?? 8787),
  token,
  agentId: process.env.AGENT_SERVER_AGENT_ID ?? 'agent-1',
  workspaceRoot,
  providers: createProviderRegistry(),
  maxConcurrentJobs: Number(process.env.AGENT_MAX_CONCURRENT_JOBS ?? 2),
  verdictTimeoutMs: Number(process.env.AGENT_VERDICT_TIMEOUT_MS ?? 300_000),
  sandbox,
});

console.log(
  `[agent-server] listening on ws://127.0.0.1:${started.port}/ws as ${process.env.AGENT_SERVER_AGENT_ID ?? 'agent-1'}`,
);
console.log(`[agent-server] workspace root: ${workspaceRoot}`);
console.log(
  `[agent-server] sandbox: ${sandbox.backend} (memory ${sandbox.memoryMaxMb}MB, cpu ${sandbox.cpuPercent}%, tasks ${sandbox.tasksMax}, timeout ${sandbox.timeoutMs}ms)`,
);
console.log(`[agent-server] providers: ${createProviderRegistry().list().join(', ')}`);

let closing = false;
const shutdown = async (signal: string) => {
  if (closing) return;
  closing = true;
  console.log(`[agent-server] ${signal} received; draining`);
  await started.stop();
  process.exit(0);
};

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
