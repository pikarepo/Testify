import { createHash } from 'node:crypto';
import { z } from 'zod';

/**
 * Wire contract between the Main Server (`apps/api/modules/agent-bridge`) and
 * the Agent Server (`apps/agent-server`). This is the ONLY code the two
 * deployments share at runtime: envelopes, job specs and result payloads.
 *
 * Trust boundary: everything arriving from the agent side is untrusted. The
 * Main bridge re-validates every payload with `catalogImportDto`
 * (packages/shared/request-dtos/catalog.ts) plus semantic checks before any
 * database write. Agent-side validation is a convenience early-warning only.
 */

export const PROTOCOL_VERSION = 1 as const;

/**
 * Scopes a user token can carry. Admin sessions carry every scope implicitly;
 * user tokens only ever get the subset their role may hold (see the token
 * service), so a student token can never be upgraded by editing a request.
 */
export const AGENT_SCOPES = [
  'agent:jobs:create',
  'agent:jobs:read:own',
  'agent:jobs:cancel:own',
  'agent:catalog:import',
  'agent:jobs:read:all',
  'agent:jobs:approve',
  'agent:tokens:manage',
  'agent:providers:manage',
] as const;
export type AgentScope = (typeof AGENT_SCOPES)[number];
export const AgentScopeSchema = z.enum(AGENT_SCOPES);

/** Scopes a student may hold; everything else is admin-only. */
export const STUDENT_AGENT_SCOPES: readonly AgentScope[] = [
  'agent:jobs:create',
  'agent:jobs:read:own',
  'agent:jobs:cancel:own',
];

/** Scopes only an admin may grant, including to an admin's own token. */
export const ADMIN_ONLY_AGENT_SCOPES: readonly AgentScope[] = [
  'agent:catalog:import',
  'agent:jobs:read:all',
  'agent:jobs:approve',
  'agent:tokens:manage',
  'agent:providers:manage',
];

/** Chunk size for result payloads sent over the socket (256 KiB of JSON). */
export const RESULT_CHUNK_CHARS = 256 * 1024;

export const JobKindSchema = z.enum(['questions', 'study_content']);
export type JobKind = z.infer<typeof JobKindSchema>;

/** What the Main Server asks an agent to generate. */
export const JobSpecSchema = z.object({
  jobId: z.uuid(),
  kind: JobKindSchema,
  /** Subject the generated content belongs to (slug or existing subject id). */
  subject: z.string().trim().min(1).max(200),
  prompt: z.string().trim().min(1).max(20_000),
  /** Source material (e.g. extracted PDF text) the agent must ground on. */
  sourceText: z.string().max(2_000_000).optional(),
  /** Canonical chapter/topic structure (targets.json shape) when fixed. */
  structure: z
    .object({
      subject: z.string().trim().min(1).max(200),
      midterm: z
        .object({ code: z.string().trim().min(1).max(30), name: z.string().trim().min(1).max(120) })
        .optional(),
      chapters: z
        .array(
          z.object({
            title: z.string().trim().min(2).max(160),
            weight: z.coerce.number().min(0).max(100),
            topics: z.array(
              z.object({
                title: z.string().trim().min(2).max(160),
                weight: z.coerce.number().min(0).max(100),
                target: z.coerce.number().int().min(0).max(5000),
              }),
            ),
          }),
        )
        .min(1)
        .max(200),
    })
    .optional(),
  /** Existing chapter the study content attaches to (study_content jobs). */
  chapterId: z.uuid().optional(),
  /** Preferred provider/model; the agent server may substitute its own default. */
  provider: z.string().trim().min(1).max(80).optional(),
  model: z.string().trim().min(1).max(120).optional(),
  /** Agent-side fix-and-resend attempts allowed after a Main rejection. */
  maxAttempts: z.coerce.number().int().min(1).max(10).default(3),
  /** Idempotency key chosen by the caller; retries reuse the same job. */
  idempotencyKey: z.string().trim().min(1).max(200).optional(),
});
export type JobSpec = z.infer<typeof JobSpecSchema>;

/** One study-content item produced by an agent (verified again on Main). */
export const StudyContentItemSchema = z.object({
  title: z.string().trim().min(2).max(160),
  kind: z.enum(['link', 'note']),
  url: z.string().trim().max(2000).optional(),
  /** Note body for `kind: "note"`; stored as the content URL by the catalog layer. */
  body: z.string().trim().max(50_000).optional(),
});
export type StudyContentItem = z.infer<typeof StudyContentItemSchema>;

export const StudyContentPayloadSchema = z.object({
  items: z.array(StudyContentItemSchema).min(1).max(200),
});
export type StudyContentPayload = z.infer<typeof StudyContentPayloadSchema>;

/**
 * Result meta sent before the chunks. `payloadSha256` covers the exact JSON
 * text of the payload (a `catalogImportType` for question jobs, a
 * `StudyContentPayload` for study-content jobs); the bridge reassembles the
 * chunks and refuses anything whose hash does not match.
 */
export const ResultMetaSchema = z.object({
  jobId: z.uuid(),
  kind: JobKindSchema,
  agentId: z.string().trim().min(1).max(80),
  provider: z.string().trim().min(1).max(80),
  model: z.string().trim().min(1).max(120),
  attempt: z.coerce.number().int().min(1).max(10),
  chunkCount: z.coerce.number().int().min(1).max(10_000),
  totalChars: z.coerce.number().int().min(1).max(50_000_000),
  payloadSha256: z.string().regex(/^[a-f0-9]{64}$/),
  questionCount: z.coerce.number().int().min(0).max(1_000_000).optional(),
});
export type ResultMeta = z.infer<typeof ResultMetaSchema>;

/** Verdict the Main bridge sends back for one result attempt. */
export const VerificationVerdictSchema = z.object({
  jobId: z.uuid(),
  attempt: z.coerce.number().int().min(1).max(10),
  status: z.enum(['accepted', 'rejected']),
  /** Human/machine readable issues; empty on accept. */
  issues: z.array(z.string().trim().min(1).max(500)).max(200).default([]),
  /** Catalog import result summary on accept (ids/counts from the RPC). */
  importResult: z.record(z.string(), z.unknown()).optional(),
});
export type VerificationVerdict = z.infer<typeof VerificationVerdictSchema>;

/** Discriminated message union carried inside the envelope. */
export const AgentMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('hello'), agentId: z.string().min(1).max(80), version: z.literal(1) }),
  z.object({ type: z.literal('job.assign'), job: JobSpecSchema }),
  z.object({ type: z.literal('job.cancel'), jobId: z.uuid() }),
  z.object({ type: z.literal('result.meta'), meta: ResultMetaSchema }),
  z.object({
    type: z.literal('result.chunk'),
    jobId: z.uuid(),
    attempt: z.coerce.number().int().min(1).max(10),
    index: z.coerce.number().int().min(0).max(10_000),
    data: z.string().max(RESULT_CHUNK_CHARS + 1024),
  }),
  z.object({
    type: z.literal('result.end'),
    jobId: z.uuid(),
    attempt: z.coerce.number().int().min(1).max(10),
  }),
  z.object({ type: z.literal('job.progress'), jobId: z.uuid(), message: z.string().max(500) }),
  z.object({ type: z.literal('job.failed'), jobId: z.uuid(), message: z.string().max(2000) }),
  z.object({ type: z.literal('verification.verdict'), verdict: VerificationVerdictSchema }),
  z.object({ type: z.literal('ping') }),
  z.object({ type: z.literal('pong') }),
]);
export type AgentMessage = z.infer<typeof AgentMessageSchema>;

/** Every frame is `{ v, id, type, payload }`; `id` correlates request/response. */
export const EnvelopeSchema = z.object({
  v: z.literal(PROTOCOL_VERSION),
  id: z.uuid(),
  /** Correlation id: the job id when the frame belongs to a job, else null. */
  jobId: z.uuid().nullable().default(null),
  sentAt: z.string().datetime(),
  message: AgentMessageSchema,
});
export type Envelope = z.infer<typeof EnvelopeSchema>;

export function makeEnvelope(message: AgentMessage, jobId: string | null = null): Envelope {
  return {
    v: PROTOCOL_VERSION,
    id: crypto.randomUUID(),
    jobId,
    sentAt: new Date().toISOString(),
    message,
  };
}

/** Parse one raw frame; returns null instead of throwing on untrusted input. */
export function parseEnvelope(raw: unknown): Envelope | null {
  const text = typeof raw === 'string' ? raw : null;
  if (text === null) return null;
  try {
    const parsed = EnvelopeSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function sha256Hex(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

/** Split a serialized payload into ordered chunks for `result.chunk` frames. */
export function chunkText(text: string, chunkChars: number = RESULT_CHUNK_CHARS): string[] {
  const chunks: string[] = [];
  for (let i = 0; i < text.length; i += chunkChars) chunks.push(text.slice(i, i + chunkChars));
  return chunks.length > 0 ? chunks : [''];
}

/** Timing-safe shared-secret comparison for the handshake token. */
export function tokenMatches(expected: string | undefined, presented: string | undefined): boolean {
  if (!expected || !presented) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(presented);
  if (a.length !== b.length) return false;
  // Constant-time-ish compare without pulling in a dependency.
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= (a[i] as number) ^ (b[i] as number);
  return diff === 0;
}
