# Work Split — Applied Physics Bank (2000 MCQs)

Three AI contributors coordinate through this directory and the shared docs.
Everything below is enforced by the build script and is duplicated nowhere:
- `targets.json` — exact per-topic target counts.
- `CONTRIBUTING.md` — format rules, ownership table, output contract.
- `WORK-SPLIT.md` — this file: who owns what now.
- `bank-status.ts --remaining` — live progress.
- `build-catalog-bank.ts` — validate + build the import JSON.

Rule: never write questions for a topic that already has an Owner other than
you. If a topic is marked **open**, claim it by writing your name in
`CONTRIBUTING.md` and here, then write your questions and rerun the status
script before handing off.

Hand-off protocol (works across AI turns):
1. Finish a topic up to its target (do not overshoot; do not undershoot unless
   you hit a hard constraint and leave a note).
2. Run `bun scripts/bank-status.ts --remaining` and `bun scripts/build-catalog-bank.ts`.
   If the build fails, fix the TSV in this same directory and re-run.
3. Run `bun scripts/bank-status.ts --remaining` once more to confirm the
   remaining list still matches what you expected to add.
4. Record your completion here and in `CONTRIBUTING.md` (no "done" if the
   build still fails, and no skips on validation errors).

## Assigned slots

AI A — Buffy slot was superseded. OpenCode completed Chapter 1 and the DC/AC
pair. Do NOT overwrite `01d-ohms-law.tsv` or `02a-dc-ac.tsv`.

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
| 1 | Electrical Charge | 39 | 39 | template build (done) |
| 1 | Coulomb's Law | 41 | 41 | template build (done) |
| 1 | Voltage | 44 | 43 | template build (pdf-limited) |
| 1 | Conduction in Conductors | 39 | 39 | template build (done) |
| 1 | Current | 33 | 33 | template build (done) |
| 1 | Ampere | 30 | 30 | template build (done) |
| 1 | Resistance | 31 | 31 | template build (done) |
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
Slack plan after Chapter 1 fills up (pick whichever is next **open**):
- AI B should prefer Chapter 2 — series and DC/AC family.
- AI C should prefer Chapter 3 — parallel resistance and KCL.
Do not start a new chapter until the previous chapter's Ohm's Law family is
fully done (no validation errors, no remaining count in that chapter).

## Output locations

Only write new `.tsv` files inside this directory. Each file is tab-separated:

```
@chapter<TAB>Atomic Structure and Material Properties<TAB>33.33
@topic<TAB>Ohm's Law<TAB>6.51
prompt<TAB>correct option<TAB>wrong1<TAB>wrong2<TAB>wrong3<TAB>concept<TAB>E|M|D<TAB>C|S|A|N
```

Exact same column count on every line (8). The correct answer always goes in
field 2; the build shuffles options and recomputes `correctOption`.

## Rules to keep prompts from colliding

- A prompt must be unique across the whole bank (the build checks this).
- For formula/calculation topics, vary the unknown being asked for: different
  values, different given side (voltage/resistance/current), different wording,
  and different distractors. Don't just change one number and re-ask the same
  prompt.
- Rotate the four combination of difficulty + type across a topic so each
  ~quarter is a different corner of the 2x2 mix: (easy, C), (moderate, C),
  (easy, A), (moderate, A), etc. Keep ~25% easy, ~50% moderate, ~25%
   difficult, and mix C/S/A/N.

## Shared vocabulary for concept tags (pre-agreed to keep tags consistent)

Concept tags are short and use lowercase phrases, e.g. `ohms law formula`,
`v-i graph slope`, `termperature coefficient`, `non-ohmic device`. Pick a tag
and reuse it for similar angles inside the same topic. If a tag does not fit
any existing one, keep it short and unique but not verbose.

## Validation before you call a topic done

1. `bun scripts/build-catalog-bank.ts` exits 0 and prints the build summary.
2. `bun scripts/bank-status.ts --remaining` shows no remaining count for the
   topic you finished.
3. No error about duplicate prompts, malformed lines, or duplicated options.
4. If anything fails, fix the file in this directory and re-run until the
build exits 0.

## Example: a clean file for the Ohm's Law family

```
@chapter	Atomic Structure and Material Properties	33.33
@topic	Ohm's Law	6.51
At constant temperature a conductor obeys Ohm's law if its resistance:	stays constant	changes with current	varies with voltage	increases with time	ohms law condition	E	C
Two resistors 2 Ω and 4 Ω in series across 9 V draw a current of:	1.5 A	4.5 A	0.5 A	2 A	series circuit calculation	M	A
A 12 V battery is connected to a 3 Ω resistor. The current is:	4 A	36 A	0.25 A	9 A	current calculation	M	A
```

(The example lines are illustrative only — overwrite or append to reach the
actual target counts; do not leave both the example and the full set in the
same file.)

## Reviewer quick checklist (if a reviewer AI is in the loop)

- Every prompt 10–600 chars, every option 1–200 chars, exactly 4 options.
- "all of the above" / "none of the above" absent.
- No duplicate correct option text.
- Correct option is plausible, sensible, unique.
- Difficulty mix and type mix approximately right per topic.
- No near-duplicate prompts within the topic or across the bank.

## Master-prompt quality standard

The "3-10 words per option" rule is a PREFERENCE for prose options only. Short numeric/scientific options (e.g., `10^-10 m`, `12 u`, `0.6 A`, `electrons`, `protons`) are VALID and must not be flagged as violations. Enforce instead: one unambiguous correct answer, realistic plausible distractors, parallel grammar across options, roughly equal length for prose options, concise <=2-line prompts, balanced conceptual/scenario/application/analytical types, ~25/50/25 difficulty, no duplicate or near-paraphrased prompts, and accurate answer keys.

`targets.json` is the canonical syllabus source for exact chapter/topic titles, weights, and targets. Any supplied user JSON for this bank must match `targets.json` exactly.

## Shared files every contributor reads first

- `targets.json`
- `CONTRIBUTING.md`
- `WORK-SPLIT.md` (this file)
- `scripts/bank-status.ts --remaining`
- `scripts/build-catalog-bank.ts`
