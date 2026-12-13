import { type ResultMeta, ResultMetaSchema, sha256Hex } from 'agent-protocol';

interface PendingResult {
  meta: ResultMeta;
  chunks: (string | undefined)[];
  received: number;
}

export interface AssembledResult {
  ok: boolean;
  text?: string;
  issues: string[];
}

/**
 * Reassembles chunked result frames and enforces the hash/size contract before
 * a single byte is parsed. A mismatched hash is a rejection, never a retry of
 * the same bytes.
 */
export class ResultAssembler {
  private readonly pending = new Map<string, PendingResult>();

  constructor(private readonly maxChars: number) {}

  begin(rawMeta: unknown): { ok: boolean; issues: string[] } {
    const parsed = ResultMetaSchema.safeParse(rawMeta);
    if (!parsed.success) {
      return {
        ok: false,
        issues: parsed.error.issues.map((issue) => `result.meta: ${issue.message}`),
      };
    }
    const meta = parsed.data;
    if (meta.totalChars > this.maxChars) {
      return {
        ok: false,
        issues: [`Payload is ${meta.totalChars} chars; the limit is ${this.maxChars}.`],
      };
    }
    this.pending.set(key(meta.jobId, meta.attempt), {
      meta,
      chunks: new Array<string | undefined>(meta.chunkCount),
      received: 0,
    });
    return { ok: true, issues: [] };
  }

  append(jobId: string, attempt: number, index: number, data: string): string[] {
    const pending = this.pending.get(key(jobId, attempt));
    if (!pending) return [`Received a chunk for an unknown result (${jobId}#${attempt}).`];
    if (index < 0 || index >= pending.meta.chunkCount) {
      return [`Chunk index ${index} is outside 0..${pending.meta.chunkCount - 1}.`];
    }
    if (pending.chunks[index] === undefined) pending.received += 1;
    pending.chunks[index] = data;

    // Stop buffering absurd payloads: a rogue agent must not exhaust Main RAM.
    const buffered = pending.chunks.reduce((sum, chunk) => sum + (chunk?.length ?? 0), 0);
    if (buffered > this.maxChars) {
      this.pending.delete(key(jobId, attempt));
      return [`Payload exceeded the ${this.maxChars}-char limit while streaming.`];
    }
    return [];
  }

  finish(jobId: string, attempt: number): AssembledResult {
    const pending = this.pending.get(key(jobId, attempt));
    if (!pending) return { ok: false, issues: [`No result metadata for ${jobId}#${attempt}.`] };
    this.pending.delete(key(jobId, attempt));

    const { meta } = pending;
    if (
      pending.received !== meta.chunkCount ||
      pending.chunks.some((chunk) => chunk === undefined)
    ) {
      return {
        ok: false,
        issues: [
          `Expected ${meta.chunkCount} chunk(s), received ${pending.received} for ${jobId}#${attempt}.`,
        ],
      };
    }

    const text = pending.chunks.join('');
    if (text.length !== meta.totalChars) {
      return {
        ok: false,
        issues: [`Payload length ${text.length} does not match declared ${meta.totalChars}.`],
      };
    }
    if (text.length > this.maxChars) {
      return { ok: false, issues: [`Payload exceeds the ${this.maxChars}-char limit.`] };
    }
    const digest = sha256Hex(text);
    if (digest !== meta.payloadSha256) {
      return {
        ok: false,
        issues: [`Payload SHA-256 mismatch (declared ${meta.payloadSha256}, received ${digest}).`],
      };
    }
    return { ok: true, text, issues: [] };
  }

  /** Drop any half-received result for a cancelled/expired job. */
  discard(jobId: string): void {
    for (const key of [...this.pending.keys()]) {
      if (key.startsWith(`${jobId}:`)) this.pending.delete(key);
    }
  }

  metaFor(jobId: string, attempt: number): ResultMeta | null {
    return this.pending.get(key(jobId, attempt))?.meta ?? null;
  }
}

function key(jobId: string, attempt: number): string {
  return `${jobId}:${attempt}`;
}
