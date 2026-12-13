import { randomBytes } from 'node:crypto';
import { chmodSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server as NetServer, type Socket as NetSocket } from 'node:net';
import { join } from 'node:path';
import {
  chunkText,
  type Envelope,
  type JobSpec,
  makeEnvelope,
  parseEnvelope,
  StudyContentPayloadSchema,
  sha256Hex,
  tokenMatches,
  type VerificationVerdict,
} from '../../packages/agent-protocol';
import { type BuilderTargets, buildCatalogBank } from './builder/build-catalog-bank';
import type { ProviderRegistry } from './providers/types';
import { resolveSandboxConfig, type SandboxConfig } from './sandbox/config';
import { SandboxLauncher } from './sandbox/launcher';
import { WorkerRequestSchema } from './worker/protocol';
import { type JobWorkspace, WorkspaceManager } from './workspace/manager';

export interface SupervisorConfig {
  port: number;
  /** Shared secret with the Main Server; workers never receive it. */
  token: string;
  agentId: string;
  workspaceRoot: string;
  providers: ProviderRegistry;
  /** Concurrent jobs per agent process. */
  maxConcurrentJobs?: number;
  /** How long to wait for the Main Server's verdict per attempt. */
  verdictTimeoutMs?: number;
  /** Worker isolation. Defaults to env-driven detection (bwrap, else direct). */
  sandbox?: SandboxConfig;
  /** Worker entrypoint; defaults to `worker/worker-entry.ts` next to this file. */
  workerEntry?: string;
  /** Cap on the text a worker may produce (defence against a runaway model). */
  maxWorkerOutputChars?: number;
  log?: (line: string) => void;
}

interface ActiveJob {
  job: JobSpec;
  cancelled: boolean;
  abort: AbortController;
}

interface Waiter {
  resolve: (verdict: VerificationVerdict) => void;
  reject: (error: Error) => void;
}

type Socket = Bun.ServerWebSocket<{ id: string }>;

/**
 * Trusted supervisor: owns the Main Server socket, provider keys, the IPC
 * listener and the workspace root. Every job runs in a separate sandboxed
 * worker process that can only write inside its own workspace, has no network
 * and no provider keys — it must ask this supervisor for completions.
 */
export class Supervisor {
  private readonly config: SupervisorConfig;
  private readonly sockets = new Set<Socket>();
  private readonly active = new Map<string, ActiveJob>();
  private readonly waiters = new Map<string, Waiter>();
  private readonly workspaces: WorkspaceManager;
  private readonly sandbox: SandboxLauncher;
  private readonly sandboxConfig: SandboxConfig;
  private readonly workerEntry: string;
  private stopping = false;

  constructor(config: SupervisorConfig) {
    this.config = config;
    this.workspaces = new WorkspaceManager(config.workspaceRoot);
    this.sandboxConfig = config.sandbox ?? resolveSandboxConfig();
    this.sandbox = new SandboxLauncher(this.sandboxConfig);
    this.workerEntry = config.workerEntry ?? join(import.meta.dir, 'worker', 'worker-entry.ts');
  }

  get agentId(): string {
    return this.config.agentId;
  }

  get sandboxBackend(): string {
    return this.sandbox.backend;
  }

  attach(socket: Socket): void {
    this.sockets.add(socket);
    this.send(socket, makeEnvelope({ type: 'hello', agentId: this.config.agentId, version: 1 }));
    this.log(`main server connected (${this.sockets.size} socket(s))`);
  }

  detach(socket: Socket): void {
    this.sockets.delete(socket);
    this.log(`main server disconnected (${this.sockets.size} socket(s))`);
  }

  onMessage(_socket: Socket, raw: string | Buffer): void {
    const text = typeof raw === 'string' ? raw : raw.toString('utf8');
    const envelope = parseEnvelope(text);
    if (!envelope) {
      this.log('dropped malformed frame');
      return;
    }

    const message = envelope.message;
    switch (message.type) {
      case 'job.assign':
        void this.startJob(message.job);
        break;
      case 'job.cancel':
        this.cancelJob(message.jobId);
        break;
      case 'verification.verdict': {
        const waiter = this.waiters.get(waiterKey(message.verdict.jobId, message.verdict.attempt));
        waiter?.resolve(message.verdict);
        break;
      }
      case 'ping':
        this.sendAll(makeEnvelope({ type: 'pong' }));
        break;
      case 'hello':
        this.sendAll(makeEnvelope({ type: 'hello', agentId: this.config.agentId, version: 1 }));
        break;
      default:
        // result/ack frames are Main-bound only; ignore stale echoes.
        break;
    }
  }

  async shutdown(): Promise<void> {
    this.stopping = true;
    for (const [jobId, job] of this.active) {
      job.cancelled = true;
      job.abort.abort();
      this.workspaces.remove(this.config.agentId, jobId);
    }
    for (const waiter of this.waiters.values()) {
      waiter.reject(new Error('Supervisor shutting down.'));
    }
    this.waiters.clear();
    this.active.clear();
  }

  private async startJob(job: JobSpec): Promise<void> {
    if (this.stopping) return;
    if (this.active.has(job.jobId)) return;

    const limit = this.config.maxConcurrentJobs ?? 2;
    if (this.active.size >= limit) {
      this.log(`rejecting ${job.jobId}: at concurrency limit (${limit})`);
      this.sendAll(
        makeEnvelope(
          { type: 'job.failed', jobId: job.jobId, message: `Agent is busy (limit ${limit}).` },
          job.jobId,
        ),
      );
      return;
    }

    const active: ActiveJob = { job, cancelled: false, abort: new AbortController() };
    this.active.set(job.jobId, active);
    try {
      await this.runWithAttempts(active);
    } catch (error) {
      this.sendAll(
        makeEnvelope(
          {
            type: 'job.failed',
            jobId: job.jobId,
            message: error instanceof Error ? error.message.slice(0, 2000) : String(error),
          },
          job.jobId,
        ),
      );
    } finally {
      this.active.delete(job.jobId);
      this.workspaces.remove(this.config.agentId, job.jobId);
    }
  }

  private cancelJob(jobId: string): void {
    const job = this.active.get(jobId);
    if (job) {
      job.cancelled = true;
      // Kills the sandbox process group; the worker cannot linger.
      job.abort.abort();
    }
    this.log(`cancel requested for ${jobId}`);
  }

  private async runWithAttempts(active: ActiveJob): Promise<void> {
    const { job } = active;
    const maxAttempts = job.maxAttempts ?? 3;
    const workspace = this.workspaces.create(this.config.agentId, job.jobId);
    let feedback: string[] = [];

    if (job.sourceText) {
      mkdirSync(workspace.input, { recursive: true });
      writeFileSync(join(workspace.input, 'source.txt'), job.sourceText.slice(0, 2_000_000));
    }

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      if (active.cancelled) return;
      this.progress(job.jobId, `attempt ${attempt}/${maxAttempts}`);

      try {
        const text = await this.runWorker(active, workspace, attempt, feedback);
        const serialized = this.serialize(job, text);
        if (!serialized.ok) {
          feedback = serialized.issues;
          this.progress(job.jobId, `attempt ${attempt} output rejected locally`);
          continue;
        }

        if (active.cancelled) return;
        this.sendResult(
          job,
          attempt,
          serialized.text,
          serialized.questionCount,
          serialized.provider,
          serialized.model,
        );

        const verdict = await this.waitForVerdict(job.jobId, attempt);
        if (verdict.status === 'accepted') {
          this.progress(job.jobId, 'verdict accepted');
          return;
        }
        feedback = verdict.issues.length > 0 ? verdict.issues : ['Output was rejected.'];
        this.progress(job.jobId, `verdict rejected (attempt ${attempt})`);
      } catch (error) {
        if (active.cancelled) return;
        feedback = [error instanceof Error ? error.message : String(error)];
        this.progress(job.jobId, `attempt ${attempt} failed: ${feedback[0]?.slice(0, 200)}`);
      }
    }

    this.sendAll(
      makeEnvelope(
        {
          type: 'job.failed',
          jobId: job.jobId,
          message: `Gave up after ${maxAttempts} attempt(s). Last issues: ${feedback
            .slice(0, 5)
            .join(' | ')
            .slice(0, 1800)}`,
        },
        job.jobId,
      ),
    );
  }

  /**
   * One attempt = one sandboxed worker process. The worker receives the job
   * (not the keys), writes TSV/JSON into its workspace and exits; this method
   * starts the per-job IPC socket that proxies provider completions.
   */
  private async runWorker(
    active: ActiveJob,
    workspace: JobWorkspace,
    attempt: number,
    feedback: string[],
  ): Promise<string> {
    const { job } = active;
    const jobPath = join(workspace.input, 'job.json');
    writeFileSync(jobPath, JSON.stringify(job), 'utf8');

    const resultPath = join(workspace.output, 'result.txt');
    const socketPath = join(workspace.dir, 'ipc.sock');
    const workerToken = randomBytes(24).toString('hex');

    const server = await this.openIpcSocket(socketPath, workerToken, {
      job,
      attempt,
      feedback,
      workspaceDir: workspace.dir,
    });

    try {
      const result = await this.sandbox.run(
        {
          workspaceDir: workspace.dir,
          command: [process.execPath, this.workerEntry],
          env: {
            AGENT_JOB_PATH: jobPath,
            AGENT_RESULT_PATH: resultPath,
            AGENT_WORKER_SOCKET: socketPath,
            AGENT_WORKER_TOKEN: workerToken,
          },
          timeoutMs: this.sandboxConfig.timeoutMs,
        },
        active.abort.signal,
      );

      if (result.timedOut) {
        throw new Error(
          `Worker timed out after ${this.sandboxConfig.timeoutMs}ms (${result.backend} sandbox).`,
        );
      }
      if (result.exitCode !== 0) {
        const detail = (result.stderr || result.stdout).trim().slice(-1500);
        throw new Error(
          `Worker exited ${result.exitCode ?? result.signal}: ${detail || 'no output'}`,
        );
      }
      return this.readWorkerResult(resultPath, job.jobId);
    } finally {
      await closeServer(server);
      try {
        rmSync(socketPath, { force: true });
      } catch {
        // Socket already gone.
      }
    }
  }

  private readWorkerResult(path: string, jobId: string): string {
    let text: string;
    try {
      text = readFileSync(path, 'utf8');
    } catch {
      throw new Error(`Worker for ${jobId} produced no result file.`);
    }
    if (text.trim().length === 0) throw new Error('Worker produced an empty result.');
    const max = this.config.maxWorkerOutputChars ?? 8_000_000;
    if (text.length > max) {
      throw new Error(`Worker output is ${text.length} chars; the limit is ${max}.`);
    }
    return text;
  }

  private openIpcSocket(
    socketPath: string,
    token: string,
    context: { job: JobSpec; attempt: number; feedback: string[]; workspaceDir: string },
  ): Promise<NetServer> {
    return new Promise((resolve, reject) => {
      const server = createServer((socket) => {
        let buffer = '';
        socket.setEncoding('utf8');
        socket.on('data', (chunk: string) => {
          buffer += chunk;
          if (buffer.length > 400_000) {
            socket.destroy();
            return;
          }
          let newline = buffer.indexOf('\n');
          while (newline >= 0) {
            const line = buffer.slice(0, newline);
            buffer = buffer.slice(newline + 1);
            void this.handleWorkerLine(socket, line, token, context);
            newline = buffer.indexOf('\n');
          }
        });
        socket.on('error', () => {
          // A worker that dies mid-request is handled by the attempt path.
        });
      });
      server.once('error', reject);
      server.listen(socketPath, () => {
        try {
          chmodSync(socketPath, 0o600);
        } catch {
          // Best effort: the workspace itself is already 0700.
        }
        resolve(server);
      });
    });
  }

  private async handleWorkerLine(
    socket: NetSocket,
    line: string,
    token: string,
    context: { job: JobSpec; attempt: number; feedback: string[]; workspaceDir: string },
  ): Promise<void> {
    const respond = (payload: unknown) => {
      try {
        socket.write(`${JSON.stringify(payload)}\n`);
      } catch {
        // Worker already disconnected.
      }
    };

    let parsed: ReturnType<typeof WorkerRequestSchema.safeParse>;
    try {
      parsed = WorkerRequestSchema.safeParse(JSON.parse(line));
    } catch {
      respond({ type: 'error', message: 'Malformed worker message.' });
      return;
    }
    if (!parsed.success) {
      respond({ type: 'error', message: 'Invalid worker message shape.' });
      return;
    }
    const request = parsed.data;
    if (!tokenMatches(token, request.token)) {
      // A worker that guesses the socket path still cannot use it.
      respond({ type: 'error', message: 'Unauthorized worker request.' });
      return;
    }

    if (request.type === 'progress') {
      this.progress(context.job.jobId, request.message);
      return;
    }

    try {
      const provider = this.config.providers.resolve(context.job.provider);
      const output = await provider.generate({
        job: context.job,
        attempt: context.attempt,
        feedback: context.feedback,
        workspaceDir: context.workspaceDir,
        messages: { system: request.system, user: request.user },
      });
      respond({
        type: 'completion',
        text: output.text,
        provider: output.provider,
        model: output.model,
      });
    } catch (error) {
      respond({
        type: 'error',
        message: (error instanceof Error ? error.message : String(error)).slice(0, 2000),
      });
    }
  }

  /** TSV -> JSON (questions) or JSON items (study content). Never trusted downstream. */
  private serialize(
    job: JobSpec,
    text: string,
  ):
    | {
        ok: true;
        text: string;
        questionCount?: number;
        provider: string;
        model: string;
      }
    | { ok: false; issues: string[] } {
    const provider = job.provider ?? 'fake';
    const model = job.model ?? 'default';

    if (job.kind === 'questions') {
      if (!job.structure) {
        return { ok: false, issues: ['No chapter/topic structure was pinned for this job.'] };
      }
      const targets: BuilderTargets = {
        subject: job.structure.subject,
        chapters: job.structure.chapters.map((chapter) => ({
          title: chapter.title,
          weight: chapter.weight,
          topics: chapter.topics.map((topic) => ({
            title: topic.title,
            weight: topic.weight,
            target: topic.target,
          })),
        })),
      };
      const built = buildCatalogBank([{ name: 'agent-output.tsv', text }], targets, {
        shuffle: true,
        midterm: job.structure.midterm ?? null,
      });
      if (!built.ok) return { ok: false, issues: built.errors.slice(0, 100) };
      return {
        ok: true,
        text: JSON.stringify(built.payload),
        questionCount: built.questionCount,
        provider,
        model,
      };
    }

    try {
      const parsed = StudyContentPayloadSchema.safeParse(JSON.parse(text));
      if (!parsed.success) {
        return {
          ok: false,
          issues: parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`),
        };
      }
      return { ok: true, text: JSON.stringify(parsed.data), provider, model };
    } catch {
      return { ok: false, issues: ['Study content output is not valid JSON.'] };
    }
  }

  private sendResult(
    job: JobSpec,
    attempt: number,
    payloadText: string,
    questionCount: number | undefined,
    provider: string,
    model: string,
  ): void {
    const chunks = chunkText(payloadText);
    this.sendAll(
      makeEnvelope(
        {
          type: 'result.meta',
          meta: {
            jobId: job.jobId,
            kind: job.kind,
            agentId: this.config.agentId,
            provider,
            model,
            attempt,
            chunkCount: chunks.length,
            totalChars: payloadText.length,
            payloadSha256: sha256Hex(payloadText),
            questionCount,
          },
        },
        job.jobId,
      ),
    );
    chunks.forEach((data, index) => {
      this.sendAll(
        makeEnvelope({ type: 'result.chunk', jobId: job.jobId, attempt, index, data }, job.jobId),
      );
    });
    this.sendAll(makeEnvelope({ type: 'result.end', jobId: job.jobId, attempt }, job.jobId));
  }

  private waitForVerdict(jobId: string, attempt: number): Promise<VerificationVerdict> {
    const key = waiterKey(jobId, attempt);
    const timeoutMs = this.config.verdictTimeoutMs ?? 300_000;
    return new Promise<VerificationVerdict>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiters.delete(key);
        reject(new Error('Timed out waiting for the Main Server verdict.'));
      }, timeoutMs);
      this.waiters.set(key, {
        resolve: (verdict) => {
          clearTimeout(timer);
          this.waiters.delete(key);
          resolve(verdict);
        },
        reject: (error) => {
          clearTimeout(timer);
          this.waiters.delete(key);
          reject(error);
        },
      });
    });
  }

  private progress(jobId: string, message: string): void {
    this.sendAll(
      makeEnvelope({ type: 'job.progress', jobId, message: message.slice(0, 500) }, jobId),
    );
  }

  private send(socket: Socket, envelope: Envelope): void {
    try {
      socket.send(JSON.stringify(envelope));
    } catch {
      this.sockets.delete(socket);
    }
  }

  private sendAll(envelope: Envelope): void {
    const frame = JSON.stringify(envelope);
    for (const socket of this.sockets) {
      try {
        socket.send(frame);
      } catch {
        this.sockets.delete(socket);
      }
    }
  }

  private log(line: string): void {
    (this.config.log ?? ((value: string) => console.log(`[agent-server] ${value}`)))(line);
  }
}

function waiterKey(jobId: string, attempt: number): string {
  return `${jobId}:${attempt}`;
}

function closeServer(server: NetServer): Promise<void> {
  return new Promise((resolve) => {
    server.close(() => resolve());
    // Do not wait forever on a half-open worker connection.
    const timer = setTimeout(resolve, 250) as unknown as { unref?: () => void };
    timer.unref?.();
  });
}

export interface RunningSupervisor {
  supervisor: Supervisor;
  port: number;
  stop: () => Promise<void>;
}

/** Loopback-only server; the Main Server dials in with the shared token. */
export function startSupervisor(config: SupervisorConfig): RunningSupervisor {
  const supervisor = new Supervisor(config);

  const server = Bun.serve<{ id: string }>({
    port: config.port,
    hostname: '127.0.0.1',
    fetch(request, bunServer) {
      const url = new URL(request.url);
      const bearer = request.headers
        .get('authorization')
        ?.replace(/^Bearer\s+/i, '')
        .trim();
      const presented = url.searchParams.get('token') ?? bearer ?? '';
      if (url.pathname !== '/ws' || !tokenMatches(config.token, presented)) {
        return new Response('Unauthorized', { status: 401 });
      }
      if (bunServer.upgrade(request, { data: { id: 'main' } })) return undefined;
      return new Response('WebSocket upgrade failed', { status: 400 });
    },
    websocket: {
      open(socket) {
        supervisor.attach(socket);
      },
      message(socket, raw) {
        supervisor.onMessage(socket, raw as string | Buffer);
      },
      close(socket) {
        supervisor.detach(socket);
      },
    },
  });

  return {
    supervisor,
    port: server.port ?? config.port,
    stop: async () => {
      await supervisor.shutdown();
      server.stop(true);
    },
  };
}
