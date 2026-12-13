import { afterAll, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { JobSpec, VerificationVerdict } from '../../../packages/agent-protocol';
import { AgentWsClient } from '../../api/modules/agent-bridge/infrastructure/agent-ws.client';
import { verifyQuestionsPayload } from '../../api/modules/agent-bridge/infrastructure/verifier';
import { createProviderRegistry } from '../providers';
import { startSupervisor } from '../supervisor';

const structure: NonNullable<JobSpec['structure']> = {
  subject: 'Physics',
  chapters: [
    {
      title: 'Atomic Structure',
      weight: 100,
      topics: [{ title: 'Bohr Model', weight: 100, target: 2 }],
    },
  ],
};

const workspaceRoot = mkdtempSync(join(tmpdir(), 'agent-ws-test-'));

afterAll(() => {
  rmSync(workspaceRoot, { recursive: true, force: true });
});

describe('agent websocket round trip', () => {
  test('assigns a job, streams chunks and returns an accepted verdict', async () => {
    const started = startSupervisor({
      port: 0,
      token: 'test-token',
      agentId: 'agent-test',
      workspaceRoot,
      providers: createProviderRegistry({}),
      maxConcurrentJobs: 1,
      verdictTimeoutMs: 10_000,
      // The launcher runs the real worker entrypoint. Defaults to the dev
      // backend; set AGENT_TEST_SANDBOX=bwrap to prove the same flow with OS
      // isolation (read-only root, writable workspace, no network).
      sandbox: {
        backend: (process.env.AGENT_TEST_SANDBOX as 'direct' | 'bwrap' | undefined) ?? 'direct',
        memoryMaxMb: 512,
        cpuPercent: 50,
        tasksMax: 64,
        timeoutMs: 30_000,
      },
      workerEntry: join(import.meta.dir, '..', 'worker', 'worker-entry.ts'),
      log: () => {},
    });

    const failures: string[] = [];
    let resolved: VerificationVerdict | null = null;

    const client = new AgentWsClient({
      url: `ws://127.0.0.1:${started.port}/ws`,
      token: 'test-token',
      maxPayloadChars: 8_000_000,
      log: () => {},
      onResult: async (meta, text) => {
        const outcome = verifyQuestionsPayload(text, {
          structure,
          minQuestions: 1,
          maxQuestions: 50,
        });
        const verdict: VerificationVerdict = {
          jobId: meta.jobId,
          attempt: meta.attempt,
          status: outcome.accepted ? 'accepted' : 'rejected',
          issues: outcome.issues,
        };
        if (verdict.status === 'accepted') resolved = verdict;
        return verdict;
      },
      onFailure: async (_jobId, message) => {
        failures.push(message);
      },
    });

    client.start();
    // Wait for the transport to report connected before assigning.
    for (let i = 0; i < 100 && !client.status().connected; i++) {
      await Bun.sleep(20);
    }
    expect(client.status().connected).toBe(true);

    const job: JobSpec = {
      jobId: crypto.randomUUID(),
      kind: 'questions',
      subject: 'Physics',
      prompt: 'Generate two questions about the Bohr model.',
      structure,
      provider: 'fake',
      maxAttempts: 1,
    };
    client.assign(job);

    for (let i = 0; i < 250 && resolved === null; i++) {
      await Bun.sleep(20);
    }

    expect(failures).toEqual([]);
    expect(resolved).not.toBeNull();
    expect((resolved as VerificationVerdict | null)?.status).toBe('accepted');

    client.stop();
    await started.stop();
  }, 15_000);
});
