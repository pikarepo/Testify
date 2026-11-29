# Applied Physics Bank — Shared Contribution Guide

Target: **2000 MCQs** for `POST /api/catalog/import`, fixed scope:
3 chapters, 45 topics, weights as published. Do not add, rename, merge or drop chapters/topics.

Machine-readable targets live in `targets.json`. Progress:

```bash
bun scripts/bank-status.ts             # per-topic table
bun scripts/bank-status.ts --remaining # only what is left
bun scripts/build-catalog-bank.ts      # build + validate import JSON
```

## Where work goes

Add `.tsv` files in this directory (any name ending in `.tsv`). The build merges
files by chapter title and topic title, so several contributors can append to
the same topic from different files without conflicts.

Each file is tab-separated. Header lines:

```
@chapter<TAB>DC vs AC Current and Series Resistors<TAB>33.33
@topic<TAB>Direct Current (DC)<TAB>7.62
```

Chapter and topic titles must match `targets.json` **exactly** (including
`Coulomb's Law`, `Advantages of AC over DC`, `(Special Case)` and hyphen vs dash).
The chapter line may be repeated in every file; the build merges duplicates by
title and ignores the repeated weight.

Question line = **exactly 8 tab-separated fields**:

```
prompt <TAB> correct option <TAB> wrong 1 <TAB> wrong 2 <TAB> wrong 3 <TAB> concept <TAB> E|M|D <TAB> C|S|A|N
```

| Field | Rule |
| --- | --- |
| prompt | 10–600 chars, unique across the whole bank (normalised for punctuation/case) |
| options | exactly 4; each 1–200 chars; all different; correct answer goes in field 2 |
| concept | short tag, 0–120 chars (e.g. `terminal voltage`) |
| difficulty | `E` easy, `M` moderate, `D` difficult |
| type | `C` conceptual, `S` scenario, `A` application, `N` analytical |

The build shuffles options deterministically per prompt and computes
`correctOption`, so never worry about answer position. Never write JSON by hand.

Example line:

```
Two plates 2 mm apart have 12 V across them. The field between them is:	6000 V/m	24 V/m	600 V/m	0.17 V/m	field calculation	M	A
```

## Non-negotiable quality rules

1. One unambiguously correct answer; distractors plausible but wrong.
2. No "all of the above" / "none of the above"; the build rejects them.
3. Options parallel in grammar and roughly equal in length; 3–10 words ideally for prose options (see quality standard note below).
4. No duplicate or paraphrased duplicates (prompt uniqueness is enforced).
5. Mix within each topic: ~25% easy, ~50% moderate, ~25% difficult; and a mix of
   conceptual, scenario, application and analytical.
6. Numeric questions: keep arithmetic checkable and answers exact. Use 10⁻⁹ style
   exponents, not LaTeX.
7. Cover distinct angles per topic (definition, unit, graph, formula, scaling,
   measurement, fault/scenario, misconception, design choice) instead of
   re-asking the same point with new numbers.
8. Never put a tab character inside a field; use spaces.

**Master-prompt quality standard:** the "3-10 words per option" rule is a PREFERENCE for prose options only. Short numeric/scientific options (e.g., `10^-10 m`, `12 u`, `0.6 A`, `electrons`, `protons`) are VALID and must not be flagged as violations. Enforce instead: one unambiguous correct answer, realistic plausible distractors, parallel grammar across options, roughly equal length for prose options, concise <=2-line prompts, balanced conceptual/scenario/application/analytical types, ~25/50/25 difficulty, no duplicate or near-paraphrased prompts, and accurate answer keys.

**Canonical syllabus source:** `targets.json` is the canonical source for exact chapter/topic titles, weights, and targets. Any supplied user JSON for this bank must match `targets.json` exactly.

## Ownership (avoid duplicate work)

Claim a topic by putting your name in its Owner cell below, and only write to
topics you own. When a topic reaches its target, mark it done and stop adding.

| Chapter | Topic | Target | Authored | Owner |
| --- | --- | ---: | ---: | --- |
| 1 | Atomic Structure Basics | 44 | 35 | template build (pdf-limited) |
| 1 | Atomic Number and Periodic Table | 34 | 31 | template build (pdf-limited) |
| 1 | Shells, Orbits, and Energy Levels | 42 | 23 | template build (pdf-limited) |
| 1 | Valence Electrons | 32 | 28 | template build (pdf-limited) |
| 1 | Energy Levels and Ionization Energy | 37 | 21 | template build (pdf-limited) |
| 1 | Categories of Materials - Conductors | 36 | 36 | template build (done) |
| 1 | Semiconductors | 37 | 36 | template build (pdf-limited) |
| 1 | Insulators | 35 | 35 | template build (done) |
| 1 | Electrical Charge | 39 | 39 | Buffy (done) |
| 1 | Coulomb's Law | 41 | 41 | Buffy (done) |
| 1 | Voltage | 44 | 43 | template build (pdf-limited) |
| 1 | Conduction in Conductors | 39 | 39 | template build (done) |
| 1 | Current | 33 | 33 | Buffy (done) |
| 1 | Ampere | 30 | 30 | Buffy (done) |
| 1 | Resistance | 31 | 31 | Buffy (done) |
| 1 | Ohm's Law | 43 | 43 | OpenCode (done) |
| 1 | Limitations of Ohm's Law | 36 | 36 | OpenCode (done) |
| 1 | Problems on Ohm's Law | 33 | 33 | OpenCode (done) |
| 2 | Direct Current (DC) | 51 | 51 | OpenCode (done) |
| 2 | Alternating Current (AC) | 53 | 53 | OpenCode (done) |
| 2 | Key Differences Between DC and AC | 53 | 53 | template build (done) |
| 2 | Advantages of AC over DC | 41 | 41 | template build (done) |
| 2 | Advantages of DC over AC | 36 | 36 | template build (done) |
| 2 | Resistors in Series | 43 | 43 | template build (done) |
| 2 | Series Resistance Formula | 37 | 37 | template build (done) |
| 2 | Equal-Value Series Resistors | 38 | 38 | template build (done) |
| 2 | Current in a Series Circuit | 39 | 39 | template build (done) |
| 2 | Application of Ohm's Law in Series Circuits | 54 | 54 | template build (done) |
| 2 | Voltage Sources in Series | 45 | 45 | template build (done) |
| 2 | Kirchhoff's Voltage Law (KVL) | 49 | 49 | template build (done) |
| 2 | Voltage Dividers | 50 | 50 | template build (done) |
| 2 | Voltage-Divider Formula | 39 | 39 | template build (done) |
| 2 | Power in Series Circuits | 38 | 38 | template build (done) |
| 3 | Resistors in Parallel | 61 | 61 | template build (done) |
| 3 | Parallel Circuit Identification Rule | 51 | 50 | template build (pdf-limited) |
| 3 | Voltage in a Parallel Circuit | 57 | 57 | template build (done) |
| 3 | Kirchhoff's Current Law (KCL) | 68 | 63 | template build (pdf-limited) |
| 3 | Total Parallel Resistance | 61 | 57 | template build (pdf-limited) |
| 3 | Formula for Total Parallel Resistance | 62 | 55 | template build (pdf-limited) |
| 3 | Two Resistors in Parallel (Special Case) | 48 | 42 | template build (pdf-limited) |
| 3 | Equal-Value Resistors in Parallel (Special Case) | 45 | 40 | template build (pdf-limited) |
| 3 | Determining Unknown Parallel Resistor | 49 | 45 | template build (pdf-limited) |
| 3 | Current Sources in Parallel | 51 | 48 | template build (pdf-limited) |
| 3 | Current Dividers | 63 | 58 | template build (pdf-limited) |
| 3 | Current-Divider Formulas for Two Branches | 52 | 48 | template build (pdf-limited) |
Snapshot: **1903 / 2000 authored, 97 remaining (PDF-scope limited; no out-of-syllabus padding)** (regenerate with the status script).

## Output contract

`bun scripts/build-catalog-bank.ts` writes to `apps/api/data/catalog/applied-physics/`:

- `applied-physics.json` — payload with all 3 chapters and 45 topics; topics
  with no authored questions yet are emitted empty, so partial banks still build
- `applied-physics-batch-1..4.json` — same chapters/topics, questions split
  round-robin so each batch is independently importable and incremental

Weights, chapter order and topic order always come from `targets.json`, so a
partially authored bank is valid while contributors are still working.

Payload shape (validated against `CatalogImportDTOSchema`):

```json
{
  "subject": { "slug": "applied-physics", "name": "Applied Physics", "description": "..." },
  "midterm": { "code": "mid-1", "name": "Midterm 1", "position": 0, "isActive": true },
  "chapters": [
    {
      "title": "DC vs AC Current and Series Resistors",
      "description": "",
      "position": 1,
      "weightPercent": 33.33,
      "topics": [
        {
          "title": "Direct Current (DC)",
          "description": "",
          "position": 0,
          "weightPercent": 7.62,
          "questions": [
            {
              "prompt": "...",
              "concept": "...",
              "difficulty": "moderate",
              "type": "application",
              "options": ["...", "...", "...", "..."],
              "correctOption": 2,
              "position": 0
            }
          ]
        }
      ]
    }
  ]
}
```

Import is transactional: send a batch, check the response, continue with the next.
Reuse the same chapter/topic titles so records merge instead of duplicating.