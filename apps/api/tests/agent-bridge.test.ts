import { describe, expect, test } from 'bun:test';
import { type JobSpec, type ResultMeta, sha256Hex } from 'agent-protocol';
import { AgentBridgeAppService } from '../modules/agent-bridge/application/agent-bridge.app.service';
import { defaultAgentPolicy } from '../modules/agent-bridge/application/policy';
import type { GenerationJobRecord } from '../modules/agent-bridge/application/types';
import { ResultAssembler } from '../modules/agent-bridge/infrastructure/result-assembler';
import {
  verifyQuestionsPayload,
  verifyStudyContentPayload,
} from '../modules/agent-bridge/infrastructure/verifier';

const structure: NonNullable<JobSpec['structure']> = {
  subject: 'Physics',
  chapters: [
    {
      title: 'Atomic Structure',
      weight: 100,
      topics: [{ title: 'Bohr Model', weight: 100, target: 1 }],
    },
  ],
};

const payload = {
  subject: { slug: 'physics', name: 'Physics', description: '' },
  chapters: [
    {
      title: 'Atomic Structure',
      description: '',
      position: 0,
      weightPercent: 100,
      topics: [
        {
          title: 'Bohr Model',
          description: '',
          position: 0,
          weightPercent: 100,
          questions: [
            {
              prompt: 'What does the Bohr model describe in atoms?',
              concept: 'model',
              difficulty: 'easy',
              type: 'conceptual',
              questionKind: 'mcq',
              expectedAnswer: null,
              answerHint: null,
              options: ['Electron shells', 'Protons', 'Neutrons', 'Photons'],
              correctOption: 0,
              position: 0,
            },
          ],
        },
      ],
    },
  ],
};

const text = JSON.stringify(payload);

const metaFor = (jobId: string, kind: 'questions' | 'study_content' = 'questions'): ResultMeta => ({
  jobId,
  kind,
  agentId: 'agent-1',
  provider: 'fake',
  model: 'fake-1',
  attempt: 1,
  chunkCount: 1,
  totalChars: text.length,
  payloadSha256: sha256Hex(text),
  questionCount: 1,
});

describe('verification gate', () => {
  test('accepts a valid payload', () => {
    const outcome = verifyQuestionsPayload(text, {
      structure,
      minQuestions: 1,
      maxQuestions: 100,
    });
    expect(outcome.accepted).toBe(true);
    expect(outcome.questionCount).toBe(1);
  });

  test('rejects duplicate prompts', () => {
    const duplicated = {
      ...payload,
      chapters: [
        {
          ...payload.chapters[0],
          topics: [
            {
              ...payload.chapters[0]!.topics[0],
              questions: [
                payload.chapters[0]!.topics[0]!.questions[0],
                payload.chapters[0]!.topics[0]!.questions[0],
              ],
            },
          ],
        },
      ],
    };
    const outcome = verifyQuestionsPayload(JSON.stringify(duplicated), {
      structure,
      minQuestions: 1,
      maxQuestions: 100,
    });
    expect(outcome.accepted).toBe(false);
    expect(outcome.issues.join('\n')).toContain('Duplicate prompt');
  });

  test('rejects chapters outside the pinned structure', () => {
    const foreign = {
      ...payload,
      chapters: [{ ...payload.chapters[0], title: 'Quantum Field Theory' }],
    };
    const outcome = verifyQuestionsPayload(JSON.stringify(foreign), {
      structure,
      minQuestions: 1,
      maxQuestions: 100,
    });
    expect(outcome.accepted).toBe(false);
    expect(outcome.issues.join('\n')).toContain('not part of this job');
  });

  test('enforces question count bounds', () => {
    const outcome = verifyQuestionsPayload(text, { minQuestions: 5, maxQuestions: 100 });
    expect(outcome.accepted).toBe(false);
    expect(outcome.issues.join('\n')).toContain('at least 5');
  });

  test('rejects note bodies above the catalog column limit', () => {
    const study = JSON.stringify({
      items: [{ title: 'Long note', kind: 'note', body: 'x'.repeat(2001) }],
    });
    const outcome = verifyStudyContentPayload(study);
    expect(outcome.accepted).toBe(false);
    expect(outcome.issues.join('\n')).toContain('2000 characters');
  });

  test('accepts a valid study-content payload', () => {
    const study = JSON.stringify({
      items: [{ title: 'Bohr model notes', kind: 'note', body: 'Shells and quantised energy.' }],
    });
    expect(verifyStudyContentPayload(study).accepted).toBe(true);
  });
});

describe('result assembler', () => {
  test('reassembles verified chunks', () => {
    const jobId = '11111111-1111-4111-8111-111111111111';
    const assembler = new ResultAssembler(8_000_000);
    const chunks = [text.slice(0, 100), text.slice(100, 300), text.slice(300)];
    assembler.begin({ ...metaFor(jobId), chunkCount: chunks.length });
    chunks.forEach((chunk, index) => {
      assembler.append(jobId, 1, index, chunk);
    });
    const result = assembler.finish(jobId, 1);
    expect(result.ok).toBe(true);
    expect(result.text).toBe(text);
  });

  test('rejects a hash mismatch', () => {
    const assembler = new ResultAssembler(8_000_000);
    const jobId = '22222222-2222-4222-8222-222222222222';
    assembler.begin({ ...metaFor(jobId), chunkCount: 1 });
    // Same length, different bytes: only the hash check can catch this.
    assembler.append(jobId, 1, 0, `${text.slice(0, -1)}]`);
    const result = assembler.finish(jobId, 1);
    expect(result.ok).toBe(false);
    expect(result.issues.join('\n')).toContain('SHA-256');
  });
});

function jobRecord(overrides: Partial<GenerationJobRecord>): GenerationJobRecord {
  return {
    jobId: '33333333-3333-4333-8333-333333333333',
    requestedByUserId: 'user-1',
    requesterRole: 'student',
    tokenId: null,
    kind: 'questions',
    visibility: 'private',
    status: 'queued',
    subject: 'Physics',
    chapterId: null,
    structure,
    instruction: 'Generate questions',
    sourceText: null,
    provider: null,
    model: null,
    agentId: null,
    attempts: 0,
    maxAttempts: 3,
    idempotencyKey: null,
    payloadSha256: null,
    questionCount: null,
    verificationIssues: [],
    importResult: null,
    resultPayload: null,
    approvedByUserId: null,
    approvedAt: null,
    errorMessage: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    completedAt: null,
    ...overrides,
  };
}

function buildService(job: GenerationJobRecord) {
  const rows = new Map<string, GenerationJobRecord>([[job.jobId, job]]);
  const imports: unknown[] = [];
  const assigned: string[] = [];

  const jobs = {
    findById: async (id: string) => rows.get(id) ?? null,
    findByIdempotencyKey: async () => null,
    update: async (id: string, patch: Partial<GenerationJobRecord>) => {
      const existing = rows.get(id);
      if (!existing) return null;
      const next = { ...existing, ...patch };
      rows.set(id, next);
      return next;
    },
    create: async () => job,
    list: async () => ({ rows: [...rows.values()], total: rows.size }),
    addQuestionsGenerated: async () => {},
    countActive: async () => rows.size,
    expireStale: async () => 0,
  };

  const catalog = {
    importBulk: async (input: Record<string, unknown>) => {
      imports.push(input);
      return { chapters: 1 };
    },
    createLinkContent: async () => ({ id: 'content-1' }),
  };

  const transport = {
    start: () => {},
    stop: () => {},
    status: () => ({
      configured: true,
      connected: true,
      url: 'ws://127.0.0.1:8787/ws',
      agentId: 'agent-1',
      lastMessageAt: null,
    }),
    assign: (spec: JobSpec) => assigned.push(spec.jobId),
    cancel: () => {},
    verdict: () => {},
  };

  const policy = {
    get: async () => defaultAgentPolicy(),
    update: async () => defaultAgentPolicy(),
  };

  const service = new AgentBridgeAppService({
    jobs: jobs as never,
    tokens: {} as never,
    audit: { write: async () => {} } as never,
    policy: policy as never,
    catalog: catalog as never,
    transport: transport as never,
  });

  return { service, rows, imports, assigned };
}

const admin: { userId: string; role: 'admin' } = { userId: 'admin-1', role: 'admin' };

describe('agent bridge orchestration', () => {
  test('a student job becomes a private draft and never imports', async () => {
    const job = jobRecord({});
    const { service, rows, imports } = buildService(job);

    const verdict = await service.handleAgentResult(metaFor(job.jobId), text);

    expect(verdict.status).toBe('accepted');
    expect(imports).toHaveLength(0);
    expect(rows.get(job.jobId)?.status).toBe('pending_review');
    expect(rows.get(job.jobId)?.resultPayload).not.toBeNull();
  });

  test('a rejected payload never reaches the catalog', async () => {
    const job = jobRecord({
      requesterRole: 'admin',
      visibility: 'catalog',
      requestedByUserId: 'admin-1',
    });
    const { service, rows, imports } = buildService(job);
    const duplicated = JSON.parse(text);
    duplicated.chapters[0].topics[0].questions.push(duplicated.chapters[0].topics[0].questions[0]);

    const verdict = await service.handleAgentResult(metaFor(job.jobId), JSON.stringify(duplicated));

    expect(verdict.status).toBe('rejected');
    expect(imports).toHaveLength(0);
    expect(rows.get(job.jobId)?.status).toBe('queued');
  });

  test('an admin catalog job imports exactly once', async () => {
    const job = jobRecord({
      requesterRole: 'admin',
      visibility: 'catalog',
      requestedByUserId: 'admin-1',
    });
    const { service, rows, imports } = buildService(job);

    const verdict = await service.handleAgentResult(metaFor(job.jobId), text);

    expect(verdict.status).toBe('accepted');
    expect(imports).toHaveLength(1);
    expect(rows.get(job.jobId)?.status).toBe('completed');
  });

  test('approving a review job imports it once and marks it completed', async () => {
    const job = jobRecord({
      status: 'pending_review',
      resultPayload: payload,
      attempts: 1,
      questionCount: 1,
    });
    const { service, rows, imports } = buildService(job);

    await service.approveJob(job.jobId, admin);

    expect(imports).toHaveLength(1);
    expect(rows.get(job.jobId)?.status).toBe('completed');
    expect(rows.get(job.jobId)?.approvedByUserId).toBe('admin-1');
  });

  test('a student cannot read another user’s job', async () => {
    const job = jobRecord({ requestedByUserId: 'someone-else' });
    const { service } = buildService(job);

    await expect(service.getJob(job.jobId, { userId: 'user-1', role: 'student' })).rejects.toThrow(
      'your own generation jobs',
    );
  });
});
