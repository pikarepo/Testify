import type { JobSpec } from '../../../packages/agent-protocol';
import type { AiProvider, ProviderContext, ProviderOutput } from './types';

const MAX_FAKE_QUESTIONS = 200;

const DIFFICULTIES = ['E', 'M', 'D'] as const;
const TYPES = ['C', 'S', 'A', 'N'] as const;

/**
 * Keyless provider for tests and local demos. If the job carries TSV in
 * `sourceText` it is used verbatim (an agent "echo"); otherwise a deterministic
 * TSV is synthesized from the pinned chapter/topic structure.
 */
export class FakeProvider implements AiProvider {
  readonly name = 'fake';

  async generate({ job, feedback }: ProviderContext): Promise<ProviderOutput> {
    const model = job.model ?? 'fake-1';

    if (job.kind === 'study_content') {
      return { text: this.studyJson(job), provider: this.name, model };
    }

    if (job.sourceText?.includes('\t')) {
      return { text: job.sourceText, provider: this.name, model };
    }

    return { text: this.synthesizeTsv(job, feedback), provider: this.name, model };
  }

  private studyJson(job: JobSpec): string {
    const topics = job.structure?.chapters.flatMap((chapter) => chapter.topics) ?? [];
    const items = (topics.length > 0 ? topics : [{ title: job.subject, weight: 0, target: 1 }])
      .slice(0, 20)
      .flatMap((topic) => [
        {
          title: `${topic.title} overview`,
          kind: 'note' as const,
          body: `Summary notes for ${topic.title} produced by the fake provider.`.slice(0, 2000),
        },
        {
          title: `${topic.title} reference`,
          kind: 'link' as const,
          url: `https://example.com/reference/${encodeURIComponent(topic.title)}`.slice(0, 2000),
        },
      ]);
    return JSON.stringify({ items });
  }

  /** Same 9-field TSV shape the builder expects; correct answer is column two. */
  private synthesizeTsv(job: JobSpec, feedback: string[]): string {
    if (!job.structure) {
      throw new Error(
        'The fake provider needs a pinned chapter/topic structure for question jobs.',
      );
    }

    // Feedback never changes the deterministic output; it only proves the retry
    // loop is wired. A real adapter feeds it back into the prompt.
    void feedback;

    const lines: string[] = [];
    let authored = 0;
    for (const chapter of job.structure.chapters) {
      lines.push(`@chapter\t${chapter.title}\t${chapter.weight}`);
      for (const topic of chapter.topics) {
        lines.push(`@topic\t${topic.title}\t${topic.weight}`);
        const target = Math.max(1, Math.min(topic.target || 1, 10));
        for (let i = 0; i < target && authored < MAX_FAKE_QUESTIONS; i++) {
          authored += 1;
          const stem = `${topic.title} check ${i + 1}`;
          // 9 fields: prompt, 4 options (first is the correct one), index,
          // concept, difficulty, type — the exact shape the builder parses.
          lines.push(
            [
              `Which statement about ${stem} is correct?`,
              `Correct statement about ${topic.title} number ${i + 1}`,
              `Incorrect statement about ${topic.title} number ${i + 1} (a)`,
              `Incorrect statement about ${topic.title} number ${i + 1} (b)`,
              `Incorrect statement about ${topic.title} number ${i + 1} (c)`,
              '1',
              topic.title,
              DIFFICULTIES[authored % DIFFICULTIES.length],
              TYPES[authored % TYPES.length],
            ].join('\t'),
          );
        }
      }
    }
    return lines.join('\n');
  }
}
