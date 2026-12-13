import { z } from 'zod';

/**
 * Newline-delimited JSON between a sandboxed worker and the trusted
 * supervisor. Every request carries the per-job token; a worker that guesses a
 * socket path still cannot use it.
 */
export const WorkerRequestSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('complete'),
    token: z.string().min(16).max(200),
    system: z.string().max(20_000),
    user: z.string().max(300_000),
  }),
  z.object({
    type: z.literal('progress'),
    token: z.string().min(16).max(200),
    message: z.string().max(500),
  }),
]);

export type WorkerRequest = z.infer<typeof WorkerRequestSchema>;

export const WorkerResponseSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('completion'),
    text: z.string().max(2_000_000),
    provider: z.string().max(80),
    model: z.string().max(120),
  }),
  z.object({ type: z.literal('error'), message: z.string().max(2000) }),
]);

export type WorkerResponse = z.infer<typeof WorkerResponseSchema>;

/** Environment contract for one worker process. */
export interface WorkerEnv {
  AGENT_JOB_PATH: string;
  AGENT_RESULT_PATH: string;
  AGENT_WORKER_SOCKET: string;
  AGENT_WORKER_TOKEN: string;
}
