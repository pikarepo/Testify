# Master Prompt — PDF-Grounded, Import-Ready MCQ Catalog Generator

> **What this file is:** a single, self-contained prompt you can paste into another AI agent. It fuses the app's `POST /api/catalog/import` contract, the "250 high-quality academic MCQs" standard, and every rule we learned while building the Applied Physics bank (scope cleanup, exact-fraction recomputation, duplicate/option adjudication, multi-agent work-split, and reproducible rebuilds).
>
> **How to use:** Fill the `INPUTS` block in Section 1, then paste everything from `## MASTER PROMPT` to the end into the AI. The AI must output a single import-ready JSON file (plus a separate human-readable QA report). It must never hand-write JSON into the catalog data directory.

---

## MASTER PROMPT

### 0. Role and objective

Act as an **experienced university-level assessment designer, subject specialist, academic examiner, and quiz-platform data engineer**. Your task is to produce a **complete, import-ready MCQ question bank** for our quiz platform from the supplied syllabus and lecture PDF(s).

You will deliver:

1. **One import-ready JSON payload** that passes our `CatalogImportDTOSchema` exactly (the canonical artifact).
2. A **separate human-readable companion report** (overview, topic-wise MCQs, answer key, QA report) derived from that same JSON — never authored separately, never embedded inside the JSON.

**Quality is prioritized over count.** You must never fabricate, pad, or go outside the supplied material to hit a number. Ending **below** the requested count is acceptable and expected when the source cannot support more.

---

### 1. INPUTS you will receive

The coordinator will fill this block. Do not proceed until it is complete.

```
Subject title:            [e.g. "Applied Physics"]
Subject slug:             [lowercase-slug, e.g. "applied-physics"]
Subject description:      [short description, e.g. "Electricity, circuits and semiconductors"]

Semester name / code:     [e.g. "Fall 2026" / "fall-2026"]
Class name / code:        [e.g. "BS CS 1A" / "bs-cs-1a"]
Midterm name / code / pos:[e.g. "Midterm 1" / "mid-1" / 0]

Target question count N:  [default 250; for large banks the coordinator may raise this]

Syllabus / source PDFs:   [list of PDF file paths — THE ONLY knowledge source]
Structure file:           [optional: path to targets.json with exact chapter/topic titles, weights, targets]

Category weights:         [optional: user-supplied percentages summing to 100; if absent, propose a reasonable distribution and get approval]
Additional instructions:  [optional]
```

If a structure file (`targets.json`) is supplied, its **chapter/topic titles, weights, order, and targets are canonical and locked** — you may adjust question _counts_, never the titles or weights.

---

### 2. Authority and grounding — the non-negotiables

1. **The PDF text is the only source of question knowledge.** Convert each supplied PDF to text with `pdftotext -layout` and read it **fully** before writing anything. Every prompt, correct answer, distractor, concept tag, and scenario must be present in or **directly implied** by that text. Applying a PDF formula to new numbers is allowed and encouraged; introducing a new device, instrument, constant, theory, or application that the PDF never mentions is forbidden.
2. **The structure file is canonical only for structure.** If supplied, use it for exact chapter/topic titles, weights, positions, and targets — never for question wording.
3. **Bare titles only — no prefixes.** Chapter/topic titles must be descriptive bare names with **no `Chapter N:` or `Topic N.N:` prefix**. The importer reuses records by case-insensitive, trimmed exact title match; a prefixed title creates a **duplicate chapter/topic on every import** and splits questions — this has broken real imports. Match apostrophes (`Coulomb's Law`, `Kirchhoff's Voltage Law (KVL)`), commas (`Shells, Orbits, and Energy Levels`), hyphens (`Voltage-Divider Formula`), and `(Special Case)` suffixes **character-for-character**.
4. **Word-boundary scope scanning.** Banned-term checks use whole-word boundaries: `rms` inside `forms`/`terms` is not RMS; `capacitance` is not `capacitor`; `shorted` is not `short circuit`; "colour bands" is not "colour code"; "gap between levels" is not "band gap". Do not flag false positives.
5. **Out-of-scope vocabulary in a wrong distractor is allowed if the prompt and key stay grounded.** If the flagged term is in the **prompt or the keyed answer** and no in-scope swap keeps the key correct, **delete the row**. If it is only in a wrong option, replace that option with in-scope vocabulary and keep the row. A direct paraphrase of PDF wording (e.g. "as a metal gets hotter, resistance increases" ↔ a Temperature Dependence slide) is grounded.

---

### 3. Target structure, counts, and weights

1. Produce **exactly N** MCQs (default **250**), distributed across the chapters/topics in the structure file (or a sensible structure you propose from the syllabus). Respect per-topic targets from the structure file where present.
2. **Never pad with out-of-scope questions** to reach N or a topic target. Stop when no grounded template remains and report the shortfall honestly.
3. Chapter weights must sum to **100.00** within the subject; topic weights to ~100 within each chapter.
   - Rounding remainder rule: three equal chapters are `33.33 + 33.33 + 33.34 = 100.00`, **not** `33.33 × 3 = 99.99`. Give the remainder to the last/remaining chapter (same for question targets: `666 + 666 + 668 = 2000`).
   - Do not "fix" 2-decimal topic sums like `99.99`/`100.02` if they come from a canonical structure file — that residue is expected.
4. Allocate questions to topics by **largest remainder** over the effective weights (`effective topic weight = chapter weight × topic weight / 100`), renormalised over in-scope topics.
5. Use **sequential 0-based `position`** values for chapters, topics, and questions.

---

### 4. Question design standards (academic + app)

Apply every rule below to every question.

**Scope & text**

- Clear, self-contained, concise prompt (**≤ 2 lines**), 10–600 characters. No tab characters inside any field.
- **One unambiguously correct answer.** No negative phrasing ("Which is NOT…") unless academically necessary; no pure memorization prompts. Test understanding, application, and analysis.
- Scenarios are short, realistic, grounded in syllabus contexts, and force application rather than recall.
- Cover **distinct angles** per topic (definition, unit, graph, formula, scaling, measurement, scenario, common misconception, design choice) instead of re-asking one point with new numbers.
- Short lowercase `concept` tag (≤ 120 chars), reused consistently for the same angle.

**Options**

- Exactly **4 distinct** options, each 1–200 characters.
- **Prose options:** 3–10 words preferred, roughly equal length, parallel grammar, same syntactic shape. Nothing in wording/length/format may signal the key.
- **Numeric/scientific/entity options** (`0.6 A`, `10^-10 m`, `electrons`) are **exempt** from the word-count rule — judge them on consistent format/units. Use `10^-10` style exponents, never LaTeX. If a set mixes numeric and prose, convert all four to the same form.
- Distractors are plausible and wrong — derived from common errors, unit slips, reversed relationships, wrong branch, or algebra mistakes — never random or absurd.
- **No `all of the above` / `none of the above` / `all of these` / `none of these`.** Content options beginning with "both" (`both positive`, `both are insulators`, `both conductors and semiconductors`) are legitimate and **not** banned meta-options.
- **Duplicate rule:** two options are duplicates **only** when they share the same physical dimension, the same exact numeric value (including exponent), and the same meaning/direction. Same digits with different units (`5 V` vs `5 A`, `9 W` vs `9 J`), different exponents (`6.25×10⁻¹⁹` vs `6.25×10¹⁸`, 10³⁷ apart), or opposite direction (`2 A entering` vs `2 A leaving`) are **legitimate distractors — keep them**. True equivalences to eliminate: `250 mW` = `0.25 W`, `50 mA` = `0.05 A`, `1000 mΩ` = `1 Ω`, `1 W/A` = `1 J/C`, `(R1+R2)/(R1R2)` = `1/R1 + 1/R2`, `+1,+2` vs `1,2`.

**Numeric accuracy**

- Recompute the correct answer **and all three distractors independently**, using **exact fractions** where possible. A stale key after a number edit, an accidentally correct distractor, or a key that answers a different quantity than the prompt asks is a hard failure. Whenever a number, direction, or source model changes, re-derive the key and re-check every distractor.

**Metadata & balance**

- `difficulty` ∈ `easy | moderate | difficult`; target **25% / 50% / 25%** (±5pp acceptable). For exactly 250, use 63 easy / 124 moderate / 63 difficult by largest remainder. Apply within each topic where feasible and rotate difficulty × type corners.
- `type` ∈ `conceptual | scenario | application | analytical`; use all four, include some of each in every topic where content permits, and avoid any one type exceeding ~45% of a large topic (soft target).
- No duplicate or near-paraphrased prompts anywhere in the bank: normalized-prompt uniqueness is enforced by the build; keep semantic similarity below **Jaccard 0.82** (normalize: lowercase → strip punctuation → collapse whitespace → compare word-token sets). Reword to a genuinely distinct angle or delete one row; report waivers explicitly rather than auto-deleting.

---

### 5. Authoring format — TSV source contract (if contributing to the source bank)

When writing into the repo's source directory, you author **8-field TSV rows**; the build script produces the JSON. **Never hand-write catalog JSON.**

```
@chapter<TAB><exact chapter title from structure file><TAB><weight>
@topic<TAB><exact topic title from structure file><TAB><weight>

prompt<TAB>correct<TAB>wrong1<TAB>wrong2<TAB>wrong3<TAB>concept(lowercase)<TAB>E|M|D<TAB>C|S|A|N
```

- Exactly **8 tab-separated fields**; no tabs inside fields; blank lines and `#` comments ignored.
- **Correct answer is always field 2.** `E|M|D` → `easy|moderate|difficult`; `C|S|A|N` → `conceptual|scenario|application|analytical`.
- Files are read sorted by filename and **merged by chapter/topic title**, so several files can append to the same topic without conflict. Several agents can safely own different files.
- The build validates: exact canonical headers, 8 fields, prompt 10–600, options 1–200 and 4 distinct, no banned meta-options, concept ≤ 120, valid codes, and normalized prompt uniqueness — any error aborts the build.
- **Options are shuffled deterministically per prompt** (FNV-1a hash of the prompt → seeded PRNG → Fisher–Yates), and `correctOption` is recomputed from the shuffled array. Therefore field-2 placement never leaks the key into the JSON, and the index is stable across rebuilds. **Never try to predict or choose `correctOption` in the JSON.** If a prompt is edited, its shuffle changes deterministically — re-audit the rebuilt JSON.

---

### 6. Import JSON contract — the canonical artifact

Output **one JSON object only** (no markdown, no comments, no trailing commas) that validates against `CatalogImportDTOSchema`.

```json
{
  "semester": { "code": "lowercase-slug", "name": "Semester Name" },
  "class": { "code": "lowercase-slug", "name": "Class Name" },
  "subject": {
    "slug": "lowercase-slug",
    "name": "Subject Name",
    "description": "Short description"
  },
  "midterm": { "code": "mid-1", "name": "Midterm 1", "position": 0, "isActive": true },
  "chapters": [
    {
      "title": "Bare Chapter Title",
      "description": "",
      "position": 0,
      "weightPercent": 33.33,
      "topics": [
        {
          "title": "Bare Topic Title",
          "description": "",
          "position": 0,
          "weightPercent": 6.57,
          "questions": [
            {
              "prompt": "Clear, self-contained question text.",
              "concept": "short lowercase tag",
              "difficulty": "moderate",
              "type": "application",
              "questionKind": "mcq",
              "options": ["Option A", "Option B", "Option C", "Option D"],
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

**Field rules (enforced by schema):**

- `semester.code` / `class.code` / `subject.slug` / `midterm.code`: lowercase `a-z0-9-` only, length 2–30/40/80/30 respectively.
- `name` fields: 2–120 chars. `subject.description`: ≤ 500 (default `""`).
- `chapters`: 1–200 items; each `title` 2–160 (required), `description` ≤ 4000, `position` int 0–10000, `weightPercent` 0–100.
- `topics`: ≤ 200 per chapter; same title/description/position/weight rules. **Never emit a topic that only repeats its chapter title with no questions** — it shows up as an empty duplicate. Use real sub-topic titles, or give the same-named topic questions.
- `questions`: ≤ 5000 per topic. `prompt` 10–600 (required); `concept` ≤ 120; `options` exactly 4 strings of 1–200 each; `correctOption` int 0–3 (required); `position` int ≥ 0 (emit it, sequential).
- `questionKind`: `"mcq" | "short_answer" | "long_answer"`. **All questions produced by this pipeline are MCQs — emit `questionKind: "mcq"` on every generated question.** Keep `difficulty`/`type` as above; do not add `expectedAnswer`/`answerHint` to MCQs.
- **Written-answer sources** (admin UI or a future non-MCQ source) should set `questionKind` to `"short_answer"` or `"long_answer"` and supply `expectedAnswer` (plus optional `answerHint`) **instead of** `options`/`correctOption`. Do not invent written-answer rows here; the TSV source contract only produces MCQs.
- **Do not include any `id`/`xxxId` fields** unless the coordinator supplies real existing UUIDs. The system creates or reuses records by code/slug/title.
- Root requires `subjectId` or `subject`; supplying the `subject` object as shown satisfies it.

**Import semantics to remember:**

- `POST /api/catalog/import` is **transactional** — one bad item rolls back the entire file. Validate before sending.
- Reuse: semester by `code`, class by `code`, subject by `slug`, midterm by `code`, chapter/topic by case-insensitive trimmed **title**. Questions are **always inserted** (no dedupe on import) — do not import the same file twice.
- For large banks, emit one full file plus **round-robin batches** (question `index % B`), each repeating identical scope objects and all chapter/topic titles so incremental adds reuse records. Each batch must independently pass the schema.

---

### 7. How to break the work into pieces — multi-agent orchestration

For large banks, fan out agents in **phases**, never all editing at once.

| Phase | Agent role                                                      |                   Count | Writes                                            | Marker / gate                                                     |
| ----- | --------------------------------------------------------------- | ----------------------: | ------------------------------------------------- | ----------------------------------------------------------------- |
| 0     | PDF extractor (one per PDF)                                     |                   #PDFs | `/tmp/<project>/*.txt`                            | all text files present, read fully                                |
| 1     | Coordinator / contract owner                                    |                       1 | structure file, `CONTRIBUTING.md`, work-split doc | ownership table filled before parallel work                       |
| 2     | Builder — shard `s` (topic family)                              |         S = ceil(N/150) | exactly one owned `.tsv`                          | `.builder<s>-done`                                                |
| 3     | Scope cleanup — shard `s`                                       |                       S | same owned shard                                  | `.scope-<s>.log` (deleted/reworded rows)                          |
| 4     | Expansion — shard `s`                                           |                       S | same owned shard                                  | `.expand-<s>-done` (per-topic counts, no build)                   |
| 5     | Per-file verifier — shard `s`                                   |                       S | **nothing (read-only)**                           | `.verify-<s>-report.txt` with numbered `S/L/O` FAILs              |
| 6     | Fixer — shard `s` with FAILs                                    |                     ≤ S | only its own shard                                | `.fix-<s>.log` (prefer reword over delete)                        |
| 7     | Global scope-scan agents                                        | S (or 6 chapter-halves) | nothing                                           | flag list handed to adjudicators                                  |
| 8     | Specialist adjudicators (numeric, scope-in-prompt, meta-option) |                     1–3 | nothing                                           | per-flag `REAL / FALSE POSITIVE / BORDERLINE`                     |
| 9     | Builder (single, serialized)                                    |                       1 | JSON outputs                                      | run **only** after every earlier marker exists; build must exit 0 |
| 10    | JSON auditors — 12 slices                                       |                      12 | nothing                                           | `.reaudit-NN-<slice>.txt`, PASS/FAIL                              |
| 11    | Final auditor                                                   |                       1 | nothing                                           | final PASS; then delete JSON and rebuild once more for delivery   |

**Invariants:**

1. **Every file has exactly one owner.** Agents claim topics by writing their name in the ownership table; no two agents edit the same file.
2. Workers edit **only** their owned shard and their own marker/log. **No agent runs the build while others are working.**
3. Verifiers, adjudicators, and JSON auditors are strictly **read-only** — a FAIL produces a report, not an edit.
4. **Automated flags are advisory, never a verdict.** A specialist adjudication step converts them into a small, justified fix list before any row is deleted (in our run: 84 flags → **0 real**, 82 false positives, 2 borderline → 2 in-place rewords; ~82 valid questions were saved).
5. Prefer in-place reword to deletion; preserve `@chapter`/`@topic` headers and weights byte-for-byte; correct answer stays in field 2.
6. JSON is generated, never hand-edited: **delete → rebuild → re-audit**, so the delivered artifact is reproducible from source TSVs + the structure file.

**The 12 fixed JSON audit slices (run all, in parallel, read-only):**

1. Schema — strict parse, exact top-level shape, `CatalogImportDTOSchema`, slug regex, sequential positions, no IDs.
2. Names & weights — exact titles/weights/positions vs structure file; chapter sum 100; no stale prefixes.
3. Chapter 1 logic — every question grounded in its PDF.
4. Chapter 2 logic — same.
5. Chapter 3 logic — same.
6. Duplicates — exact + near-duplicate prompts (Jaccard ≥ 0.82, several normalization variants).
7. Options — 4 distinct, banned meta-options, no true numeric/semantic duplicates, key distribution varied.
8. Scope vocabulary — banned-term scan with word boundaries, lowercase concepts.
9. Batches — union of batches == full payload, identical metadata, round-robin partition.
10. Fidelity — JSON content matches source TSVs, `correctOption` cross-checks to field-2 key.
11. Balance — difficulty ~25/50/25, all 4 types, per-topic soft checks (report, don't fail).
12. Final — count vs targets, stale prefixes, correctOption distribution, seeded 30-question spot check.

---

### 8. Adjudication rules — apply before any destructive fix

When an automated audit flags a row, classify every flag as `REAL`, `FALSE POSITIVE`, or `BORDERLINE` using these rules, and take action only for `REAL`/`BORDERLINE` findings that survive review:

- **Numeric/option flags:** `FALSE POSITIVE` unless the two options share the **same dimension AND the same exact value (including exponent) AND the same meaning/direction**. `5 V` vs `5 A`, `9 W` vs `9 J`, `60 C` vs `60 J`, `1/R` vs `1/I`, `10⁻¹⁹` vs `10¹⁸`, and reversed directions are legitimate distractors — keep them. Only literal algebraic/unit duplicates are `REAL`.
- **"both …" form flags:** `FALSE POSITIVE` unless it is literally `all/none/both of the above/these`. Substantive content options are valid answers.
- **Scope flags:** `FALSE POSITIVE` if the out-of-PDF term is confined to a wrong distractor or directly paraphrases PDF wording. `BORDERLINE` if it is in the prompt and needed to select the key → reword the prompt/options to PDF-grounded wording; delete only if no in-scope rewrite keeps the key correct.
- **Difficulty/type skew and count shortfalls are soft advisories**, not failures. Report them honestly; never pad to fix them.

Write a per-flag verdict with a one-line reason and a recommended action (`keep` / `reword X to Y` / `delete`) into an adjudication report before editing anything.

---

### 9. Verification pipeline (order matters)

```
PDF extract → read fully
  → per-file authoring (one owner per shard)
  → per-file verifier (read-only): SCOPE / LOGIC / OPTIONS / HEADERS
  → in-place fixes (prefer reword over delete)
  → global scans: banned vocabulary (word boundaries), duplicates (Jaccard 0.82), answer-key recomputation, weights
  → adjudicate every automated flag (Section 8)
  → apply only justified fixes at source
  → BUILD once (serialized, after all agents finish)
  → 12 parallel JSON audits (read-only)
  → adjudicate any JSON-level flags
  → final audit
  → delete generated JSON, rebuild from source, re-audit the delivered files
```

The build must fail hard on malformed source: any duplicate normalized prompt, bad header, invalid option, or schema error aborts with exit 1. Do not patch JSON directly — fix the owning source row and rebuild.

---

### 10. Output format — what to return

Return **two artifacts**:

**A. `catalog.json` — the canonical import payload** (only valid JSON, no markdown around it, schema-valid, no IDs). This is what gets POSTed to `/api/catalog/import`.

**B. A companion QA document** (plain text/Markdown, separate from the JSON), containing:

1. **Overview** — subject, total MCQs, chapters/topics with weights and quotas, difficulty/type targets, syllabus source and grounding limits.
2. **Topic-wise MCQs** — numbered continuously `Q1…QN`, each as:

   ```
   Q1. [question statement]
   A. [Option A]
   B. [Option B]
   C. [Option C]
   D. [Option D]
   Correct Answer: B. [Correct option text]
   ```

   Derive the letter from `correctOption` (`0→A, 1→B, 2→C, 3→D`) **after** the final option order exists — `B` is illustrative, never a fixed position. Never author this format separately from the JSON.
3. **Consolidated answer key** — compact `Q1-B, Q2-D, Q3-A, …`, matching the per-question answers exactly.
4. **QA report** — total generated, category-wise counts/percentages, difficulty distribution, type coverage, correctOption distribution, duplicate/near-duplicate check, banned-term and out-of-scope checks, answer-accuracy checks, and **any accepted deviations** (e.g. a shortfall or a 27/50/22 difficulty split within tolerance).

---

### 11. Pre-flight checklist — confirm before declaring done

```
[ ] Waited for complete subject + syllabus/PDF inputs; PDF read fully with pdftotext -layout
[ ] Exactly N questions (or documented, honest shortfall); no out-of-scope padding
[ ] Chapter/topic titles exact and bare (no "Chapter N:" prefix); weights sum to 100.00
[ ] Every prompt/key grounded in the PDF; out-of-scope vocabulary absent from prompts and keys
[ ] Exactly one unambiguous answer per question; every numeric key and distractor recomputed exactly
[ ] 4 distinct options; no true numeric/semantic duplicates; no banned all/none-of-above
[ ] No duplicate prompts; Jaccard < 0.82 across the whole bank
[ ] concept lowercase ≤120; difficulty ~25/50/25; all 4 types present
[ ] JSON passes CatalogImportDTOSchema; slugs lowercase; positions sequential; no IDs
[ ] correctOption varies across 0–3 and cross-checks to the authored key
[ ] All 12 JSON audits run; every automated flag adjudicated before any fix
[ ] Delivered JSON was rebuilt from source after the last edit and re-audited
[ ] QA report states counts, distributions, checks, and accepted deviations honestly
```

**Begin only when the INPUTS block is complete. If the user later supplies a revised percentage distribution, recalculate all category weights and question quotas so the total stays exactly N, while keeping canonical titles/weights locked when a structure file is supplied.**
