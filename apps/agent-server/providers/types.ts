import type { JobSpec, StudyContentItem } from '../../../packages/agent-protocol';

export interface ProviderContext {
  job: JobSpec;
  attempt: number;
  /** Issues from the previous Main verdict, so the worker can correct them. */
  feedback: string[];
  /** Per-job workspace; the only writable directory the worker may touch. */
  workspaceDir: string;
  /**
   * Prompt the sandboxed worker built and sent over IPC. When present the
   * adapter uses it verbatim; the worker never sees the API key itself.
   */
  messages?: { system: string; user: string };
}

/**
 * A provider only produces raw text. Question jobs must return TSV (the
 * builder converts it), study-content jobs must return JSON `{ items }`.
 * Provider implementations never write to the database or see a DB credential.
 */
export interface ProviderOutput {
  text: string;
  provider: string;
  model: string;
  /** Optional convenience for the fake provider and future adapters. */
  items?: StudyContentItem[];
}

export interface AiProvider {
  readonly name: string;
  generate(context: ProviderContext): Promise<ProviderOutput>;
}

export interface ProviderRegistry {
  resolve(name: string | undefined): AiProvider;
  list(): string[];
}
