import { QuestionBankSchema } from '../packages/shared/bank/question-bank.schema';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = join(import.meta.dir, '../apps/api/data/question-bank');
const categories = JSON.parse(readFileSync(join(dir, 'categories.json'), 'utf8'));
const parts = readdirSync(dir)
  .filter((file) => /^questions-\d+\.json$/.test(file))
  .sort();
const questions = parts.flatMap((file) =>
  JSON.parse(readFileSync(join(dir, file), 'utf8')),
);

const parsed = QuestionBankSchema.safeParse({
  version: '1.0.0',
  subject: 'Applied Physics – Electricity & Semiconductors',
  totalQuestions: questions.length,
  categories,
  questions,
});

if (!parsed.success) {
  console.error('Question bank is invalid:');
  for (const issue of parsed.error.issues) {
    console.error(` - ${issue.path.join('.')}: ${issue.message}`);
  }
  process.exit(1);
}

const bank = parsed.data;
const count = (key: 'difficulty' | 'type') => {
  const tally = new Map<string, number>();
  for (const question of bank.questions) {
    tally.set(question[key], (tally.get(question[key]) ?? 0) + 1);
  }
  return [...tally.entries()].sort((a, b) => b[1] - a[1]);
};

console.log(`Subject: ${bank.subject}`);
console.log(`Questions: ${bank.questions.length}`);
console.log(`Categories: ${bank.categories.length} (weights ${bank.categories.reduce((s, c) => s + c.weightPercent, 0)}%)`);
console.log('\nCategory distribution:');
for (const category of bank.categories) {
  const n = bank.questions.filter((question) => question.categoryId === category.id).length;
  console.log(`  ${category.id.padEnd(28)} ${String(n).padStart(3)}  (${category.weightPercent}%)`);
}
console.log('\nDifficulty distribution:');
for (const [label, n] of count('difficulty')) {
  console.log(`  ${label.padEnd(10)} ${String(n).padStart(3)}  (${((n / bank.questions.length) * 100).toFixed(1)}%)`);
}
console.log('\nQuestion-type distribution:');
for (const [label, n] of count('type')) {
  console.log(`  ${label.padEnd(12)} ${String(n).padStart(3)}  (${((n / bank.questions.length) * 100).toFixed(1)}%)`);
}
console.log('\nQuestion bank is valid.');
