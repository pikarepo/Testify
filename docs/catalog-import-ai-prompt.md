# Catalog Bulk Import AI Prompt

Use this prompt with another AI to generate import-ready MCQ JSON for `POST /api/catalog/import`.

```text
You are generating bulk MCQ catalog data for a quiz platform. Output ONLY valid JSON (no markdown, no explanation, no code fences).

## Goal
Create a complete, import-ready JSON payload for this scope:
- Semester: [SEMESTER_NAME, e.g. "Fall 2026"] (code: [semester-code, e.g. "fall-2026"])
- Class: [CLASS_NAME, e.g. "BS CS 1A"] (code: [class-code, e.g. "bs-cs-1a"])
- Subject: [SUBJECT_NAME] (slug: [subject-slug], description: [short description])
- Midterm: [MIDTERM_NAME, e.g. "Midterm 1"] (code: [mid-code, e.g. "mid-1"], position: [0-based number])
- Syllabus/source: [paste syllabus, chapter list, or topic outline here]

Generate chapters, topics, and MCQs covering the whole subject/scope. Make MCQs clear, accurate, and exam-ready.

## Required JSON format

{
  "semester": {
    "code": "lowercase-slug",
    "name": "Semester Name"
  },
  "class": {
    "code": "lowercase-slug",
    "name": "Class Name"
  },
  "subject": {
    "slug": "lowercase-slug",
    "name": "Subject Name",
    "description": "Short description"
  },
  "midterm": {
    "code": "mid-1",
    "name": "Midterm 1",
    "position": 0,
    "isActive": true
  },
  "chapters": [
    {
      "title": "Bare Chapter Title (no 'Chapter N:' prefix)",
      "description": "",
      "position": 0,
      "weightPercent": 25,
      "topics": [
        {
          "title": "Bare Topic Title (no 'Topic N.N:' prefix)",
          "description": "",
          "position": 0,
          "weightPercent": 50,
          "questions": [
            {
              "prompt": "Clear question text, at least 10 characters?",
              "concept": "Short concept label",
              "difficulty": "easy",
              "type": "conceptual",
              "options": ["Option A", "Option B", "Option C", "Option D"],
              "correctOption": 0,
              "position": 0
            }
          ]
        }
      ]
    }
  ]
}

## Strict rules (must follow)

1. Output ONLY the JSON object. No comments, no trailing commas.
2. `semester.code`, `class.code`, `subject.slug`, `midterm.code`: lowercase letters/numbers/hyphens only.
3. Each question must have exactly 4 options.
4. `correctOption` is 0-based index: 0=first option, 1=second, 2=third, 3=fourth. It must point to the correct option.
5. `difficulty`: only `"easy"`, `"moderate"`, or `"difficult"`.
6. `type`: only `"conceptual"`, `"scenario"`, `"application"`, or `"analytical"`.
7. `prompt`: 10-600 chars. `concept`: 0-120 chars. Each option: 1-200 chars.
8. `position`: integer >= 0. Use sequential positions within each topic/question list.
9. `weightPercent`: 0-100. Make chapter weights sum to ~100 within the subject; topic weights sum to ~100 within a chapter.
10. Do not include IDs unless I provide existing UUIDs. The system creates/reuses records by code/slug/title.
11. Keep chapter/topic/question counts reasonable per batch: max 200 chapters, 200 topics per chapter, 5000 questions per topic. For large subjects, split into multiple JSON files/batches.

## MCQ quality rules

- Questions must be factually correct and unambiguous.
- Exactly one clearly correct answer; distractors plausible but wrong.
- Avoid “all of the above” / “none of the above” unless necessary.
- Mix difficulty: ~40% easy, ~40% moderate, ~20% difficult (adjust if requested).
- Mix types across conceptual/scenario/application/analytical.
- Use `concept` for the specific subtopic/tag.
- No duplicate prompts within the same subject.

## Incremental/batching (important)

This JSON will be imported via `POST /api/catalog/import`. The import is transactional: if any item fails, nothing is saved.
For incremental adds, send the same semester/class/subject/midterm/chapter/topic titles with new questions; existing chapters/topics are reused and new questions are inserted.
If generating 500+ questions, split into batches (e.g. 100-500 questions per file), keeping the same scope and chapter/topic titles.

## Generate now

Generate [NUMBER] MCQs total, distributed across [N] chapters and [M] topics per chapter (or propose a sensible structure from the syllabus). Return the complete JSON.
```
