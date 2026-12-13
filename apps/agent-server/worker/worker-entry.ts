import { readFileSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import type { JobSpec } from '../../../packages/agent-protocol';
import { buildMessages } from './prompts';
import type { WorkerResponse } from './protocol';

/**
 * Untrusted worker entrypoint. Runs inside the sandbox with only:
 *   - its job workspace (read/write),
 *   - a job file, a result path, an IPC socket and a per-job token,
 *   - no provider keys, no database credentials, no control-plane access.
 *
 * It writes TSV (questions) or JSON (study content) to AGENT_RESULT_PATH and
 * exits 0. The trusted supervisor converts TSV to JSON and verifies nothing on
 * its own authority — Main still re-verifies.
 */
async function main(): Promise<void> {
  const jobPath = requireEnv('AGENT_JOB_PATH');
  const resultPath = requireEnv('AGENT_RESULT_PATH');
  const socketPath = requireEnv('AGENT_WORKER_SOCKET');
  const token = requireEnv('AGENT_WORKER_TOKEN');

  const job = JSON.parse(readFileSync(jobPath, 'utf8')) as JobSpec;
  const messages = buildMessages(job, []);

  progress(socketPath, token, `${job.kind} attempt starting`);

  const completion = await requestCompletion(socketPath, token, messages);
  writeFileSync(resultPath, completion.text, 'utf8');

  progress(socketPath, token, 'result written');
  process.exit(0);
}

function requireEnv(key: string): string {
  const value = process.env[key];
  if (!value) throw new Error(`${key} is required for the agent worker.`);
  return value;
}

function requestCompletion(
  socketPath: string,
  token: string,
  messages: { system: string; user: string },
): Promise<{ text: string; provider: string; model: string }> {
  return new Promise((resolve, reject) => {
    const socket = connect(socketPath);
    let buffer = '';
    const fail = (error: Error) => {
      socket.destroy();
      reject(error);
    };

    socket.setEncoding('utf8');
    socket.setTimeout(120_000, () => fail(new Error('IPC completion timed out.')));

    socket.on('connect', () => {
      socket.write(
        `${JSON.stringify({ type: 'complete', token, system: messages.system, user: messages.user })}\n`,
      );
    });
    socket.on('error', fail);
    socket.on('data', (chunk: string) => {
      buffer += chunk;
      const newline = buffer.indexOf('\n');
      if (newline < 0) return;
      const line = buffer.slice(0, newline);
      socket.destroy();
      try {
        const response = JSON.parse(line) as WorkerResponse;
        if (response.type === 'error') {
          reject(new Error(response.message));
          return;
        }
        resolve({ text: response.text, provider: response.provider, model: response.model });
      } catch {
        reject(new Error('Malformed IPC response from the supervisor.'));
      }
    });
  });
}

/** Progress messages are best effort: a dropped socket must not fail the job. */
function progress(socketPath: string, token: string, message: string): void {
  try {
    const socket = connect(socketPath);
    socket.on('connect', () => {
      socket.write(`${JSON.stringify({ type: 'progress', token, message })}\n`);
      socket.end();
    });
    socket.on('error', () => {});
  } catch {
    // Ignore.
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
