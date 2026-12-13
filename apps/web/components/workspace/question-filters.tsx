'use client';

import { QUESTION_TYPE_FILTERS, QUESTION_TYPE_LABELS, type QuestionTypeFilter } from 'app-frontend';
import { Check } from 'lucide-react';

import {
  DIFFICULTY_MODES,
  type DifficultyModeFilter,
  QUESTION_KIND_FILTERS,
  QUESTION_KIND_LABELS,
  type QuestionKindFilter,
} from '@/lib/topics';
import { cn } from '@/lib/utils';
import { focusRing } from './primitives';

/** Counts reported by the class blueprint for the current scope. */
export interface QuestionFilterCounts {
  questionKinds?: Array<{ kind: string; count: number }>;
  questionTypes?: Array<{ type: string; count?: number }>;
  difficulties?: Array<{ level: string; count: number }>;
}

const DIFFICULTY_LABELS: Record<DifficultyModeFilter, string> = {
  mixed: 'Mixed',
  easy: 'Easy',
  moderate: 'Moderate',
  difficult: 'Difficult',
};

function FilterSection({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-border/60 bg-card p-2.5">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h3 className="t-label min-w-0 leading-snug">{label}</h3>
        {hint && <span className="t-meta shrink-0 text-muted-foreground">{hint}</span>}
      </div>
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">{children}</div>
    </section>
  );
}

function FilterTile({
  active,
  onClick,
  label,
  count,
  role,
  disabled = false,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  count?: number;
  role: 'checkbox' | 'radio';
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        focusRing,
        'flex min-h-10 cursor-pointer items-start gap-1.5 rounded-lg border px-2.5 py-2 text-left transition-[color,background-color,border-color,box-shadow] duration-200 ease-out',
        active
          ? 'border-primary bg-primary-soft text-primary'
          : 'border-border/60 bg-card hover:bg-muted/60',
        disabled && 'cursor-not-allowed opacity-45 hover:bg-card',
      )}
    >
      <span className="min-w-0 flex-1 break-words text-fluid-2xs font-medium leading-snug">
        {label}
      </span>
      {count != null && (
        <span
          className={cn(
            't-meta shrink-0 tabular-nums',
            active ? 'text-primary' : 'text-muted-foreground',
          )}
        >
          {count}
        </span>
      )}
      <span
        aria-hidden="true"
        className={cn(
          'mt-0.5 grid size-3.5 shrink-0 place-items-center border',
          role === 'radio' ? 'rounded-full' : 'rounded',
          active ? 'border-primary bg-primary text-primary-foreground' : 'border-input/80',
        )}
      >
        {active && <Check className="size-3" />}
      </span>
    </button>
  );
}

/**
 * The practice/test filter set — answer formats, question styles and the
 * difficulty mix — in the same chapter/checkbox tiles as the topic picker.
 */
export function QuestionFilters({
  kinds,
  onKindsChange,
  types,
  onTypesChange,
  difficulty,
  onDifficultyChange,
  counts,
}: {
  kinds: QuestionKindFilter[];
  onKindsChange: (next: QuestionKindFilter[]) => void;
  types: QuestionTypeFilter[];
  onTypesChange: (next: QuestionTypeFilter[]) => void;
  difficulty: DifficultyModeFilter;
  onDifficultyChange: (next: DifficultyModeFilter) => void;
  counts?: QuestionFilterCounts;
}) {
  const hasAnyCounts =
    (counts?.questionKinds?.length ?? 0) > 0 ||
    (counts?.questionTypes?.length ?? 0) > 0 ||
    (counts?.difficulties?.length ?? 0) > 0;
  const kindCount = (kind: QuestionKindFilter) => {
    const found = counts?.questionKinds?.find((entry) => entry.kind === kind)?.count;
    if (found != null) return found;
    return hasAnyCounts ? 0 : undefined;
  };
  const typeCount = (type: QuestionTypeFilter) => {
    const found = counts?.questionTypes?.find((entry) => entry.type === type)?.count;
    if (found != null) return found;
    return hasAnyCounts ? 0 : undefined;
  };
  const difficultyCount = (mode: DifficultyModeFilter) => {
    const found = counts?.difficulties?.find((entry) => entry.level === mode)?.count;
    if (found != null) return found;
    return hasAnyCounts ? 0 : undefined;
  };
  const totalKinds = hasAnyCounts
    ? (counts?.questionKinds?.reduce((sum, entry) => sum + entry.count, 0) ?? 0)
    : undefined;
  const totalTypes = hasAnyCounts
    ? (counts?.questionTypes?.reduce((sum, entry) => sum + (entry.count ?? 0), 0) ?? 0)
    : undefined;
  const totalDifficulties = hasAnyCounts
    ? (counts?.difficulties?.reduce((sum, entry) => sum + entry.count, 0) ?? 0)
    : undefined;

  function toggleKind(kind: QuestionKindFilter) {
    onKindsChange(kinds.includes(kind) ? kinds.filter((item) => item !== kind) : [...kinds, kind]);
  }

  function toggleType(type: QuestionTypeFilter) {
    onTypesChange(types.includes(type) ? types.filter((item) => item !== type) : [...types, type]);
  }

  return (
    <div className="space-y-2.5">
      <FilterSection
        label="Answer format"
        hint={kinds.length ? `${kinds.length} of ${QUESTION_KIND_FILTERS.length}` : 'Any format'}
      >
        <FilterTile
          role="checkbox"
          active={kinds.length === 0}
          onClick={() => onKindsChange([])}
          label="All formats"
          count={totalKinds}
        />
        {QUESTION_KIND_FILTERS.map((kind) => {
          const count = kindCount(kind);
          return (
            <FilterTile
              key={kind}
              role="checkbox"
              active={kinds.includes(kind)}
              onClick={() => toggleKind(kind)}
              label={QUESTION_KIND_LABELS[kind]}
              count={count}
              disabled={count === 0}
            />
          );
        })}
      </FilterSection>

      <FilterSection
        label="Question style"
        hint={types.length ? `${types.length} of ${QUESTION_TYPE_FILTERS.length}` : 'Any style'}
      >
        <FilterTile
          role="checkbox"
          active={types.length === 0}
          onClick={() => onTypesChange([])}
          label="All styles"
          count={totalTypes}
        />
        {QUESTION_TYPE_FILTERS.map((type) => {
          const count = typeCount(type);
          return (
            <FilterTile
              key={type}
              role="checkbox"
              active={types.includes(type)}
              onClick={() => toggleType(type)}
              label={QUESTION_TYPE_LABELS[type]}
              count={count}
              disabled={count === 0}
            />
          );
        })}
      </FilterSection>

      <FilterSection label="Difficulty mix" hint="One level at a time">
        {DIFFICULTY_MODES.map((mode) => (
          <FilterTile
            key={mode}
            role="radio"
            active={difficulty === mode}
            onClick={() => onDifficultyChange(mode)}
            label={DIFFICULTY_LABELS[mode]}
            count={mode === 'mixed' ? totalDifficulties : difficultyCount(mode)}
            disabled={mode !== 'mixed' && difficultyCount(mode) === 0}
          />
        ))}
      </FilterSection>
    </div>
  );
}
