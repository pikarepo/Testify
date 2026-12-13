import {
  type Envelope,
  type JobSpec,
  makeEnvelope,
  parseEnvelope,
  type ResultMeta,
  type VerificationVerdict,
} from 'agent-protocol';
import type { AgentBridgeStatus } from '../application/types';
import { ResultAssembler } from './result-assembler';

export interface AgentWsClientOptions {
  url: string;
  token: string;
  maxPayloadChars: number;
  /** Verification + import; the returned verdict is sent back to the agent. */
  onResult: (meta: ResultMeta, payloadText: string) => Promise<VerificationVerdict>;
  /** Agent reported it gave up on a job. */
  onFailure: (jobId: string, message: string) => Promise<void>;
  log?: (line: string) => void;
}

/**
 * Minimal client surface so tests and the agent-switch flow can substitute a
 * fake without dragging in a socket.
 */
export interface AgentTransport {
  start(): void;
  stop(): void;
  status(): AgentBridgeStatus;
  assign(job: JobSpec): void;
  cancel(jobId: string): void;
  verdict(verdict: VerificationVerdict): void;
}

// Bun provides a DOM-like WebSocket client; typing it through a narrow local
// interface keeps the API tsconfig free of DOM lib assumptions.
interface ClientSocket {
  send(data: string): void;
  close(): void;
  addEventListener(type: 'open' | 'close' | 'error', listener: () => void): void;
  addEventListener(type: 'message', listener: (event: { data: unknown }) => void): void;
}

const WebSocketCtor = (
  globalThis as unknown as {
    WebSocket: new (url: string) => ClientSocket;
  }
).WebSocket;

/**
 * Outbound-only bridge. Main dials the Agent Server (loopback), authenticates
 * with the shared machine token and reconnects with exponential backoff. Jobs
 * created while disconnected stay `queued` in Postgres and are flushed on
 * connect, so a socket drop never loses work.
 */
export class AgentWsClient implements AgentTransport {
  private socket: ClientSocket | null = null;
  private connected = false;
  private readonly queue: JobSpec[] = [];
  private readonly assembler: ResultAssembler;
  private backoffMs = 1_000;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private agentId: string | null = null;
  private lastMessageAt: string | null = null;
  private stopped = true;

  constructor(private readonly options: AgentWsClientOptions) {
    this.assembler = new ResultAssembler(options.maxPayloadChars);
  }

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    try {
      this.socket?.close();
    } catch {
      // Already closed.
    }
    this.socket = null;
    this.connected = false;
  }

  status(): AgentBridgeStatus {
    return {
      configured: true,
      connected: this.connected,
      url: this.options.url,
      agentId: this.agentId,
      lastMessageAt: this.lastMessageAt,
    };
  }

  assign(job: JobSpec): void {
    this.queue.push(job);
    this.flush();
  }

  cancel(jobId: string): void {
    this.assembler.discard(jobId);
    this.send(makeEnvelope({ type: 'job.cancel', jobId }, jobId));
  }

  verdict(verdict: VerificationVerdict): void {
    this.send(makeEnvelope({ type: 'verification.verdict', verdict }, verdict.jobId));
  }

  private connect(): void {
    if (this.stopped || this.socket) return;

    let socket: ClientSocket;
    try {
      const url = new URL(this.options.url);
      // Loopback only; the token is not written to access logs (path-only logger).
      url.searchParams.set('token', this.options.token);
      socket = new WebSocketCtor(url.toString());
    } catch (error) {
      this.log(`connect failed: ${describe(error)}`);
      this.scheduleReconnect();
      return;
    }

    this.socket = socket;
    socket.addEventListener('open', () => {
      this.connected = true;
      this.backoffMs = 1_000;
      this.lastMessageAt = new Date().toISOString();
      this.startHeartbeat();
      this.log('agent server connected');
      this.flush();
    });
    socket.addEventListener('message', (event) => {
      void this.onFrame(typeof event.data === 'string' ? event.data : String(event.data));
    });
    socket.addEventListener('close', () => this.handleClose());
    socket.addEventListener('error', () => {
      try {
        socket.close();
      } catch {
        // The close handler reconnects.
      }
    });
  }

  private handleClose(): void {
    if (this.socket) this.log('agent server disconnected');
    this.socket = null;
    this.connected = false;
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    this.scheduleReconnect();
  }

  private scheduleReconnect(): void {
    if (this.stopped || this.reconnectTimer) return;
    const delay = this.backoffMs + Math.floor(Math.random() * 250);
    this.backoffMs = Math.min(this.backoffMs * 2, 30_000);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  private startHeartbeat(): void {
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = setInterval(() => {
      this.send(makeEnvelope({ type: 'ping' }));
    }, 30_000);
  }

  private flush(): void {
    if (!this.connected) return;
    while (this.queue.length > 0) {
      const job = this.queue.shift() as JobSpec;
      this.send(makeEnvelope({ type: 'job.assign', job }, job.jobId));
    }
  }

  private send(envelope: Envelope): boolean {
    if (!this.connected || !this.socket) return false;
    try {
      this.socket.send(JSON.stringify(envelope));
      return true;
    } catch (error) {
      this.log(`send failed: ${describe(error)}`);
      return false;
    }
  }

  private async onFrame(raw: string): Promise<void> {
    const envelope = parseEnvelope(raw);
    if (!envelope) {
      this.log('dropped malformed frame from the agent server');
      return;
    }
    this.lastMessageAt = new Date().toISOString();
    const message = envelope.message;

    switch (message.type) {
      case 'hello':
        this.agentId = message.agentId;
        this.log(`agent "${message.agentId}" ready`);
        break;
      case 'pong':
        break;
      case 'ping':
        this.send(makeEnvelope({ type: 'pong' }));
        break;
      case 'result.meta': {
        const begun = this.assembler.begin(message.meta);
        if (!begun.ok) {
          this.verdict({
            jobId: message.meta.jobId,
            attempt: message.meta.attempt,
            status: 'rejected',
            issues: begun.issues,
          });
        }
        break;
      }
      case 'result.chunk': {
        const issues = this.assembler.append(
          message.jobId,
          message.attempt,
          message.index,
          message.data,
        );
        if (issues.length > 0) {
          this.assembler.discard(message.jobId);
          this.verdict({
            jobId: message.jobId,
            attempt: message.attempt,
            status: 'rejected',
            issues,
          });
        }
        break;
      }
      case 'result.end':
        await this.finishResult(message.jobId, message.attempt);
        break;
      case 'job.failed':
        this.log(`job ${message.jobId} failed: ${message.message}`);
        try {
          await this.options.onFailure(message.jobId, message.message);
        } catch (error) {
          this.log(`could not record job failure: ${describe(error)}`);
        }
        break;
      case 'job.progress':
        this.log(`job ${message.jobId}: ${message.message}`);
        break;
      default:
        break;
    }
  }

  private async finishResult(jobId: string, attempt: number): Promise<void> {
    const meta = this.assembler.metaFor(jobId, attempt);
    const assembled = this.assembler.finish(jobId, attempt);

    if (!assembled.ok || !assembled.text || !meta) {
      this.verdict({
        jobId,
        attempt,
        status: 'rejected',
        issues:
          assembled.issues.length > 0
            ? assembled.issues
            : ['The result could not be assembled (missing metadata).'],
      });
      return;
    }

    try {
      const verdict = await this.options.onResult(meta, assembled.text);
      this.verdict(verdict);
    } catch (error) {
      this.log(`verification failed for ${jobId}: ${describe(error)}`);
      this.verdict({
        jobId,
        attempt,
        status: 'rejected',
        issues: [`The Main Server could not verify this payload: ${describe(error)}`.slice(0, 500)],
      });
    }
  }

  private log(line: string): void {
    (this.options.log ?? ((value: string) => console.log(`[agent-bridge] ${value}`)))(line);
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
