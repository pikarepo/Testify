import { describe, expect, test } from 'bun:test';
import { catalogImportDto } from '../../../packages/shared/request-dtos/catalog';
import {
  type BuilderTargets,
  buildCatalogBank,
  parseSources,
  runCliMain,
  shuffleOptions,
} from '../builder/build-catalog-bank';

const targets: BuilderTargets = {
  subject: 'Applied Physics',
  chapters: [
    {
      title: 'Atomic Structure',
      weight: 60,
      topics: [{ title: 'Bohr Model', weight: 40, target: 2 }],
    },
    {
      title: 'Thermodynamics',
      weight: 40,
      topics: [{ title: 'First Law', weight: 30, target: 1 }],
    },
  ],
};

const header = [
  '@chapter\tAtomic Structure\t60',
  '@topic\tBohr Model\t40',
  '@chapter\tThermodynamics\t40',
  '@topic\tFirst Law\t30',
].join('\n');

// 9 fields: prompt, 4 options (first is the correct one), index, concept, difficulty, type.
const question = (prompt: string, correct: string) =>
  [
    prompt,
    correct,
    `${correct} (wrong a)`,
    `${correct} (wrong b)`,
    `${correct} (wrong c)`,
    '1',
    'Bohr Model',
    'E',
    'C',
  ].join('\t');

const fixture = `${header}\n${question('What does the Bohr model describe?', 'Electron shells')}\n${question('Which quantity is quantised in the Bohr model?', 'Angular momentum')}\n${question('What does the first law of thermodynamics state?', 'Energy is conserved')}`;

describe('agent-side catalog builder', () => {
  test('builds a payload that passes the trusted import schema', () => {
    const built = buildCatalogBank([{ name: 'fixture.tsv', text: fixture }], targets);
    expect(built.ok).toBe(true);
    expect(built.questionCount).toBe(3);

    const parsed = catalogImportDto.safeParse(built.payload);
    expect(parsed.success).toBe(true);
  });

  test('keeps authored structure even for topics with no questions', () => {
    const built = buildCatalogBank([{ name: 'fixture.tsv', text: fixture }], targets);
    const payload = built.payload as { chapters: { title: string; topics: { title: string }[] }[] };
    expect(payload.chapters.map((chapter) => chapter.title)).toEqual([
      'Atomic Structure',
      'Thermodynamics',
    ]);
  });

  test('is deterministic: same prompt always shuffles to the same key', () => {
    const first = shuffleOptions('Deterministic prompt?', 'Correct', ['A', 'B', 'C']);
    const second = shuffleOptions('Deterministic prompt?', 'Correct', ['A', 'B', 'C']);
    expect(first).toEqual(second);
    expect(first.options[first.correctOption]).toBe('Correct');
  });

  test('rejects duplicate prompts', () => {
    const duplicate = `${fixture}\n${question('What does the Bohr model describe?', 'Electron shells')}`;
    const built = buildCatalogBank([{ name: 'dup.tsv', text: duplicate }], targets);
    expect(built.ok).toBe(false);
    expect(built.errors.join('\n')).toContain('duplicate prompt');
  });

  test('rejects chapter titles that do not match the pinned structure', () => {
    const bad = '@chapter\tUnknown Chapter\t10\n@topic\tBohr Model\t10';
    const { errors } = parseSources([{ name: 'bad.tsv', text: bad }], targets);
    expect(errors.join('\n')).toContain('unknown chapter title');
  });

  test('CLI reports validation errors instead of writing output', () => {
    const messages: string[] = [];
    const code = runCliMain({
      baseDir: '/nonexistent-base-dir-for-test',
      env: { BANK_SOURCE_DIR: 'definitely-missing' },
      log: (line) => messages.push(line),
      warn: (line) => messages.push(line),
    });
    expect(code).toBe(1);
    expect(messages.length).toBeGreaterThan(0);
  });
});
