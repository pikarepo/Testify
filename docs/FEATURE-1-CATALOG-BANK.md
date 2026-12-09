# Feature 1 — Catalog Question Bank Pipeline

> **Canonical entry point for AI agents.** If you are asked to work on the catalog question bank ("Feature 1"), start here. This page defines the feature, its source-of-truth files, the exact commands, the build artifact, and the import contract. Full generation and QA prompts live in the two linked docs — follow them for question authoring and validation.

## What this feature is

Feature 1 is the reproducible pipeline that turns PDF-grounded, hand-authored source rows into an import-ready catalog question bank for the quiz app, and imports it through the app's catalog API. The workflow is:

1. Authors add/edit TSV rows in the source directory (one owner per file) under `scripts/catalog-source/applied-physics/`.
2. A status script reports remaining question targets.
3. A deterministic build script merges the TSVs against a locked structure file and emits catalog JSON (never hand-written).
4. The generated JSON is POSTed to `POST /api/catalog/import`, which is **transactional** — a single bad item rolls back the entire import.

The bank shipped to date is **Applied Physics**; the same layout is the template for future subjects.

## Source-of-truth files

| File                                                     | Role                                                                                                                                                |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scripts/catalog-source/applied-physics/targets.json`    | Canonical structure: exact chapter/topic titles, weights, positions, and question targets. Titles/weights/order are locked; only counts may change. |
| `scripts/catalog-source/applied-physics/CONTRIBUTING.md` | Authoring rules: TSV format, ownership, instance conventions, and how to add/edit rows safely.                                                      |
| `scripts/catalog-source/applied-physics/WORK-SPLIT.md`   | Ownership table for multi-agent work: exactly one owner per shard/file.                                                                             |
| `scripts/build-catalog-bank.ts`                          | Deterministic builder: validates source TSVs, merges by chapter/topic title, shuffles options with a seeded PRNG, and writes the import JSON.       |

Supporting script: `scripts/bank-status.ts` (status/target report). Source TSVs in `scripts/catalog-source/applied-physics/` are the human-authored ground truth; generated JSON is always derived from them.

## Exact commands

Run from the repository root:

```bash
bun scripts/bank-status.ts --remaining
bun scripts/build-catalog-bank.ts
```

- `--remaining` reports the outstanding question counts per chapter/topic against `targets.json`.
- The builder must exit 0; any schema/validation error aborts with exit 1. Fix the owning source row and rebuild — never patch generated JSON by hand.

## Build artifact location

```
apps/api/data/catalog/applied-physics/
```

This directory holds the generated, import-ready catalog JSON (full payload plus any round-robin batches). These files are **derived artifacts**: safe to delete and regenerate with `bun scripts/build-catalog-bank.ts`.

## Import endpoint

```
POST /api/catalog/import
```

- The endpoint is **transactional**: if any item fails validation, nothing is saved.
- Reuse rules: semester by `code`, class by `code`, subject by `slug`, midterm by `code`, chapter/topic by case-insensitive trimmed **title**. Questions are **always inserted** (no dedupe on import) — do not import the same file twice.
- Supply the `subject` object as in the JSON contract; do not include `id`/`xxxId` fields unless real existing UUIDs were provided by the coordinator.

## Question-kind contract

The API supports `questionKind` alongside the existing `difficulty` and `type` fields, plus `expectedAnswer` and `answerHint`:

- `questionKind`: `"mcq" | "short_answer" | "long_answer"`.
- **All generated bank questions are MCQ** — set `questionKind: "mcq"` (the default for bank generation). MCQs require exactly 4 `options` and a 0-based `correctOption`; they do not use `expectedAnswer`/`answerHint`.
- `expectedAnswer` and `answerHint` are **reserved for written answers** authored through the admin UI or future written-answer sources. For `short_answer` / `long_answer`, set `questionKind` accordingly and provide `expectedAnswer`; omit `options`/`correctOption`.
- Do not invent written-answer rows in this PDF-grounded MCQ pipeline; the source TSV contract only produces MCQs.

## Full prompts (follow for generation and QA)

- [`docs/catalog-import-ai-prompt.md`](catalog-import-ai-prompt.md) — bulk import JSON prompt, required format, strict rules, MCQ quality rules, and batching.
- [`docs/master-mcq-generation-prompt.md`](master-mcq-generation-prompt.md) — full PDF-grounded master prompt: authority rules, TSV authoring contract, import JSON schema contract, multi-agent work-split, adjudication rules, verification pipeline, output format, and pre-flight checklist.

## Quick checklist for agents

- [ ] Read the two linked docs before authoring questions.
- [ ] Respect `targets.json` titles/weights/order; edit only your owned source file.
- [ ] Check remaining counts with `bun scripts/bank-status.ts --remaining`.
- [ ] Rebuild with `bun scripts/build-catalog-bank.ts`; never hand-edit generated JSON.
- [ ] Verify every generated question has `questionKind: "mcq"`, 4 options, and a valid `correctOption`.
- [ ] Import via `POST /api/catalog/import` only after validation; remember it is transactional and inserts questions without dedupe.
