import { mkdirSync, rmSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';

const SAFE_ID = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/;

export interface JobWorkspace {
  /** Root of this agent x job workspace. */
  dir: string;
  /** Read-only staged inputs (source text, PDFs) copied in by the supervisor. */
  input: string;
  /** Writable scratch space for the worker. */
  work: string;
  /** Where the worker writes TSV files; read by the trusted builder. */
  output: string;
}

/**
 * Every path a job touches is derived from an agent id and a job id, both
 * validated, then checked against the workspace root. Anything that resolves
 * outside the root is rejected rather than clamped.
 */
export class WorkspaceManager {
  private readonly root: string;

  constructor(root: string) {
    this.root = resolve(root);
    mkdirSync(this.root, { recursive: true });
  }

  get rootDir(): string {
    return this.root;
  }

  create(agentId: string, jobId: string): JobWorkspace {
    this.assertId(agentId, 'agent id');
    this.assertId(jobId, 'job id');

    const dir = this.assertInside(join(this.root, agentId, jobId));
    const workspace: JobWorkspace = {
      dir,
      input: join(dir, 'input'),
      work: join(dir, 'work'),
      output: join(dir, 'output'),
    };
    mkdirSync(workspace.input, { recursive: true });
    mkdirSync(workspace.work, { recursive: true });
    mkdirSync(workspace.output, { recursive: true });
    return workspace;
  }

  remove(agentId: string, jobId: string): void {
    try {
      const dir = this.assertInside(join(this.root, agentId, jobId));
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // A missing/already-removed workspace is not an error during cleanup.
    }
  }

  private assertId(value: string, label: string): void {
    if (!SAFE_ID.test(value)) throw new Error(`Invalid ${label}: ${JSON.stringify(value)}`);
  }

  private assertInside(candidate: string): string {
    const absolute = resolve(candidate);
    if (absolute !== this.root && !absolute.startsWith(`${this.root}${sep}`)) {
      throw new Error(`Path escapes the workspace root: ${candidate}`);
    }
    return absolute;
  }
}
