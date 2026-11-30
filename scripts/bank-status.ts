/**
 * Prints per-topic progress for the Applied Physics bank by aggregating every
 * contributor's .tsv file. Run with `bun scripts/bank-status.ts`.
 * Add `--remaining` to list only topics that still need questions. Incomplete
 * topics are a data state, not a script failure: both modes exit 0 after a
 * successful read. Add `--strict` to exit 1 while any questions are remaining.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const SOURCE_DIR = join(import.meta.dir, 'catalog-source/applied-physics');
const targets = JSON.parse(readFileSync(join(SOURCE_DIR, 'targets.json'), 'utf8')) as {
  totalQuestions: number;
  chapters: { title: string; target: number; topics: { title: string; target: number }[] }[];
};

const counts = new Map<string, number>();
for (const file of readdirSync(SOURCE_DIR).filter((f) => f.endsWith('.tsv')).sort()) {
  const lines = readFileSync(join(SOURCE_DIR, file), 'utf8').split('\n');
  let topic: string | undefined;
  for (const raw of lines) {
    const line = raw.replace(/\r$/, '');
    if (line.trim() === '' || line.startsWith('#')) continue;
    const cells = line.split('\t');
    if (cells[0] === '@chapter') continue;
    if (cells[0] === '@topic') {
      topic = cells[1]?.trim();
      continue;
    }
    if (!topic) continue;
    if (cells.length !== 8) {
      console.error(`Malformed line in ${file}: ${line.slice(0, 70)}`);
      process.exit(1);
    }
    counts.set(topic, (counts.get(topic) ?? 0) + 1);
  }
}

const chapterTargetSum = targets.chapters.reduce(
  (sum, chapter) => sum + chapter.topics.reduce((topicSum, topic) => topicSum + topic.target, 0),
  0,
);
if (chapterTargetSum !== targets.totalQuestions) {
  console.error(`targets.json: chapter targets total ${chapterTargetSum}, expected ${targets.totalQuestions}`);
  process.exit(1);
}

const onlyRemaining = process.argv.includes('--remaining');
const strict = process.argv.includes('--strict');
let done = 0;
let target = 0;

for (const chapter of targets.chapters) {
  const chapterRows = chapter.topics.map((topic) => ({
    ...topic,
    authored: counts.get(topic.title) ?? 0,
  }));
  const chapterAuthored = chapterRows.reduce((sum, row) => sum + row.authored, 0);
  const chapterTarget = chapterRows.reduce((sum, row) => sum + row.target, 0);
  done += chapterAuthored;
  target += chapterTarget;

  if (onlyRemaining) {
    const remaining = chapterRows.filter((row) => row.authored < row.target);
    if (remaining.length === 0) continue;
    console.log(`\n${chapter.title} — ${chapterAuthored}/${chapterTarget}`);
    for (const row of remaining) {
      console.log(`  need ${String(row.target - row.authored).padStart(2)}  ${row.title}`);
    }
    continue;
  }

  console.log(`\n${chapter.title} — ${chapterAuthored}/${chapterTarget}`);
  for (const row of chapterRows) {
    const gap = row.target - row.authored;
    const mark = gap === 0 ? 'done' : gap > 0 ? `need ${gap}` : `+${-gap} over`;
    console.log(`  ${String(row.authored).padStart(3)}/${String(row.target).padEnd(3)} ${mark.padEnd(9)} ${row.title}`);
  }
}

console.log(`\nTOTAL: ${done}/${target} authored, ${Math.max(0, target - done)} remaining`);
if (strict && done !== target) process.exitCode = 1;
