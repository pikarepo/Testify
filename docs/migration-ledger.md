# MIGRATION LEDGER — Quiz → Pragmatic DDD

Status: Phase 0 (discovery) complete. Phase 1 (value objects and events) written, check pending.

## Files created

| Path                                                                   | Phase | Purpose                                                                                                         |
| ---------------------------------------------------------------------- | ----- | --------------------------------------------------------------------------------------------------------------- |
| MIGRATION_LEDGER.md                                                    | 0     | This ledger.                                                                                                    |
| SAFE_FILES.md                                                          | 0     | Safe-file allowlist for assignment uploads, in the project root as requested.                                   |
| packages/domain/events/i-event.ts                                      | 1     | Shared `IEvent` interface (`type`, `occurredOn`, `payload`).                                                    |
| packages/domain/modules/attempt/value-objects/attempt-id.vo.ts         | 1     | `AttemptId` with `create` (validates) and `rehydrate` (no validation).                                          |
| packages/domain/modules/attempt/value-objects/answer.vo.ts             | 1     | `AnswerVO` with option range 0–3 or null.                                                                       |
| packages/domain/modules/attempt/events/attempt-started.event.ts        | 1     | `AttemptStartedEvent`.                                                                                          |
| packages/domain/modules/attempt/events/answer-recorded.event.ts        | 1     | `AnswerRecordedEvent`.                                                                                          |
| packages/domain/modules/attempt/events/attempt-submitted.event.ts      | 1     | `AttemptSubmittedEvent`.                                                                                        |
| packages/domain/modules/attempt/events/attempt-expired.event.ts        | 1     | `AttemptExpiredEvent`.                                                                                          |
| packages/domain/**tests**/attempt-value-objects.test.ts                | 1     | Unit tests for the value objects and events.                                                                    |
| packages/domain/aggregate-root.ts                                      | 1     | Base `AggregateRoot` (`raise`, `pullEvents`, `clearEvents`), copied from `hono_backend`.                        |
| packages/domain/events/event-bus.interface.ts                          | 1     | `IEventHandler`, `IEventBus` (in-process only).                                                                 |
| packages/domain/events/index.ts                                        | 1     | Events barrel.                                                                                                  |
| packages/domain/ports/base-repository.interface.ts                     | 1     | `IWriteRepository` (`Save` only) and `IReadRepository` (read models only).                                      |
| packages/domain/value-objects/identifier.vo.ts                         | 1     | Base `Identifier<T>`.                                                                                           |
| packages/domain/value-objects/string.vo.ts                             | 1     | Base `StringVO`.                                                                                                |
| packages/domain/value-objects/date.vo.ts                               | 1     | Base `DateVO` (getter returns a copy).                                                                          |
| packages/domain/value-objects/enum.vo.ts                               | 1     | Base `EnumVO`.                                                                                                  |
| packages/domain/value-objects/number.vo.ts                             | 1     | Base `NumberVO`.                                                                                                |
| packages/domain/value-objects/quantity.vo.ts                           | 1     | `Quantity` (whole, non-negative).                                                                               |
| packages/domain/value-objects/percentage.vo.ts                         | 1     | `Percentage` (0–100).                                                                                           |
| packages/domain/value-objects/id.vo.ts                                 | 1     | `Id` with `create` (random UUID) and `rehydrate`.                                                               |
| packages/domain/value-objects/query.vo.ts                              | 1     | `BaseQueryVO` with cursor + limit clamped to 1..50.                                                             |
| packages/domain/value-objects/index.ts                                 | 1     | Value-objects barrel.                                                                                           |
| packages/shared/types/cqrs.types.ts                                    | 1     | `Command`, `Query`, `ICommandHandler`, `IQueryHandler`, `PagedResult`; both carry `actorId: string`.            |
| packages/shared/types/pagination.types.ts                              | 1     | `CursorPage`, `CursorMeta`, `OffsetPage`, `OffsetMeta`.                                                         |
| packages/shared/request-dtos/pagination.ts                             | 1     | `CursorPaginationQuerySchema` (limit 1..50, default 20).                                                        |
| packages/domain/**tests**/base-kit.test.ts                             | 1     | Tests for the base kit and the action value objects.                                                            |
| packages/domain/**tests**/attempt-aggregate-ddd.test.ts                | 2     | Aggregate tests: events, `recordAnswer`, `submit`, `expire`, `answersSnapshot`, `rehydrate` with no validation. |
| packages/domain/modules/catalog/catalog-chapter.aggregate.ts           | 3     | `CatalogChapterAggregate`: chapter with its topics, order, weights and unique titles.                           |
| packages/domain/modules/catalog/value-objects/catalog-title.vo.ts      | 3     | `CatalogTitle`.                                                                                                 |
| packages/domain/modules/catalog/value-objects/catalog-weight.vo.ts     | 3     | `CatalogWeight`.                                                                                                |
| packages/domain/modules/catalog/value-objects/catalog-position.vo.ts   | 3     | `CatalogPosition`.                                                                                              |
| packages/domain/modules/catalog/events/*.ts                            | 3     | `ChapterCreatedEvent`, `ChapterRenamedEvent`, `TopicAddedEvent`, `TopicRemovedEvent`, plus the barrel.          |
| packages/domain/**tests**/catalog-chapter.test.ts                      | 3     | 16 tests for the catalog value objects and aggregate.                                                           |
| packages/domain/modules/enrollment/enrollment-code.aggregate.ts        | 4     | `EnrollmentCodeAggregate`: use limit, expiry, active state, admin updates.                                      |
| packages/domain/modules/enrollment/value-objects/enrollment-code.vo.ts | 4     | `EnrollmentCodeVO`: uppercase, letters/digits/dashes, 6 digits minimum.                                         |
| packages/domain/modules/enrollment/events/*.ts                         | 4     | Created, used, updated, deactivated events, plus the barrel.                                                    |
| packages/domain/**tests**/enrollment-code.test.ts                      | 4     | 20 tests for the enrollment code aggregate and value object.                                                    |
| packages/domain/modules/catalog/quiz-assignment.aggregate.ts           | 5     | `QuizAssignmentAggregate`: quiz vs file assignment, attempt limit, deadline, targeting.                         |
| packages/domain/modules/catalog/value-objects/attempt-limit.vo.ts      | 5     | `AttemptLimit` (1–50).                                                                                          |
| packages/domain/modules/catalog/events/assignment-*.ts                 | 5     | Created, deactivated and due-date-changed events.                                                               |
| packages/domain/**tests**/quiz-assignment.test.ts                      | 5     | 27 tests for the assignment aggregate and `AttemptLimit`.                                                       |
| packages/domain/modules/catalog/index.ts                               | 1c    | Catalog domain barrel.                                                                                          |
| packages/domain/modules/enrollment/index.ts                            | 1c    | Enrollment domain barrel.                                                                                       |
| packages/domain/value-objects/action-info.vo.ts                        | 1c    | Base action VO: actor id, date, reason.                                                                         |
| packages/domain/value-objects/delete-info.vo.ts                        | 1c    | Delete marker built on `ActionInfoVO`.                                                                          |
| packages/domain/value-objects/block-info.vo.ts                         | 1c    | Block marker built on `ActionInfoVO`.                                                                           |
| packages/domain/value-objects/ban-info.vo.ts                           | 1c    | Time-limited ban built on `ActionInfoVO`.                                                                       |

## Files modified

| Path                                      | Phase | What changed                                                                       | Why                                                                                                                         |
| ----------------------------------------- | ----- | ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| packages/domain/index.ts                  | 1     | Export `IEvent`.                                                                   | Barrel export.                                                                                                              |
| packages/domain/modules/attempt/index.ts  | 1     | Export the new value objects and events.                                           | Barrel export.                                                                                                              |
| packages/domain/value-objects/score.vo.ts | 1     | Added `Score.create` and the `ScoreVO` alias.                                      | The plan wants `ScoreVO.create`, and `Score` is already used by analytics and progress, so the class is reused, not copied. |
| packages/domain/index.ts                  | 1     | Export the events barrel, the base repository ports, and the value-objects barrel. | One import path for the domain.                                                                                             |
| packages/shared/types/index.ts            | 1     | Export `cqrs.types` and `pagination.types`.                                        | Barrel export.                                                                                                              |
| packages/shared/request-dtos/index.ts     | 1     | Export the cursor pagination DTO.                                                  | Barrel export.                                                                                                              |

## Files moved

| From                                                   | To                                                        | Phase |
| ------------------------------------------------------ | --------------------------------------------------------- | ----- |
| packages/shared/catalog/literals.ts                    | packages/shared/literals.ts                               | 1c    |
| packages/domain/modules/catalog/catalog.types.ts       | packages/contracts/modules/catalog/catalog.types.ts       | 6     |
| packages/domain/modules/enrollment/enrollment.types.ts | packages/contracts/modules/enrollment/enrollment.types.ts | 6     |
| packages/shared/bank/question-bank.schema.ts           | packages/domain/modules/quiz/question-bank.schema.ts      | 1c    |

## Files deleted

| Path   | Phase | What was removed | Replaced by |
| ------ | ----- | ---------------- | ----------- |
| (none) | —     | —                | —           |

## Files frozen (must not change)

| Path                                                        | Reason                               |
| ----------------------------------------------------------- | ------------------------------------ |
| packages/domain/modules/quiz/question-selection.ts          | Frozen per migration rules (R6, C11) |
| packages/domain/modules/quiz/ports/i-question-repository.ts | Read side, unchanged                 |

## Files NOT touched (for audit)

| Path                             | Reason                                                                           |
| -------------------------------- | -------------------------------------------------------------------------------- |
| apps/agent-server/**             | Separate app; not in scope                                                       |
| apps/api/modules/agent-bridge/** | Untracked WIP from another task; must not be touched or committed                |
| apps/mobile/**                   | No mobile work in this migration (rule 13.7)                                     |
| apps/web/**                      | Only if a list response shape changes; then call-sites update in the same change |

## Cross-module changes

| Path       | Module | Justification |
| ---------- | ------ | ------------- |
| (none yet) | —      | —             |

## DB changes

| Table      | Change | Reason                                                        |
| ---------- | ------ | ------------------------------------------------------------- |
| (none yet) | —      | Phase 0 only. Existing schema is described under "Discovery". |

## Discovery (Phase 0 findings)

### packages/domain/modules/quiz/

```
index.ts
quiz.types.ts
question-selection.ts      (frozen)
ports/i-question-repository.ts
```

There is no attempt aggregate in `quiz/`. Attempts live in
`packages/domain/modules/attempt/`:

```
attempt.aggregate.ts   class Attempt: start / restore / saveDraft / submit / snapshot
attempt.types.ts       AttemptState, AttemptGrade, AttemptSummary, ExamPolicy, ...
index.ts
ports/i-attempt-repository.ts   IAttemptRepository (12 methods)
```

Other domain modules: `analytics` (report builders + `IResponseRepository`),
`profile` (`IProfileRepository`), `progress` (report builders).
Shared value objects: `value-objects/score.vo.ts` (`Score` only).

### apps/api/modules/quiz/

`quiz.app.service.ts`, `infrastructure/question-bank.file.ts`,
`presentation/quiz.controller.ts`, `presentation/quiz.routes.ts`, `quiz.module.ts`.

Routes: `GET /quiz/blueprint`, `GET /quiz/practice`, `GET /quiz/admin/stats`.
There are no start/record/submit/expire routes in this module.

### apps/api/modules/attempt/

`application/attempt.app.service.ts`, `application/ports/AttemptSubmission.ts`,
`infrastructure/repositories/{attempt,attempt-query,attempt-write,attempt-review,attempt-mappers,attempt-types}.ts`,
`presentation/{attempt.controller,attempt.routes}.ts`, `attempt.module.ts`.

Routes: `POST /attempts`, `GET /attempts/active`, `GET /attempts/my`,
`GET /attempts/:id`, `PUT /attempts/:id/progress`, `POST /attempts/:id/abandon`,
`POST /attempts/:id/submit`.
Expiry is not a route: `AttemptAppService.clearExpiredActive()` runs inside
`start()` and `getActive()`.

### SQL that touches attempts / responses / questions

- `apps/api/modules/attempt/infrastructure/repositories/attempt-query.repository.ts` — 8 selects on `public.attempts` / `public.attempt_responses`.
- `.../attempt-write.repository.ts` — insert attempts, update draft, update expiry, update void, `select public.submit_attempt(...)`.
- `.../attempt-review.repository.ts` — select attempt guard, update response, update attempt totals.
- `apps/api/modules/analytics/infrastructure/response.repository.ts` — 2 selects on `public.attempt_responses`.
- `apps/api/scripts/preflight-db.ts` — table presence check.
- Migrations: 0001, 0002, 0004, 0006, 0015, 0015_zz, 0016, 0018, 0034, 0037.

### Schema (as built by migrations)

`public.attempts`: id, student_id, status (`attempt_status`), mode, questions jsonb,
question_count, correct_count, wrong_count, unanswered_count, score, percentage,
duration_seconds, started_at, submitted_at, expires_at, draft_answers jsonb,
voided_at, void_reason, extended_seconds, midterm_id, assignment_id,
pending_review_count, subject_id, chapter_id, updated_at.

`public.attempt_responses`: one row per graded question (attempt_id, student_id,
question_id, category_id, concept, difficulty, prompt, options, selected_option,
correct_option, is_correct, time_spent_seconds, position, question_kind,
answer_text, grading_status, awarded_marks, feedback, expected_answer,
subject_id, midterm_id, submitted_at).

Graded writes go through the SQL function `public.submit_attempt(11 args)`, which
updates the attempt row and inserts the response rows in one transaction.

### Analytics reads

`AnalyticsAppService` reads attempts through `IAttemptRepository.listAll()` and
`listByStudent()`, and responses through `IResponseRepository`. Report builders
(`buildOverview`, `buildStudentList`, `buildStudentReport`, `buildStudentProgress`)
are pure functions in `packages/domain/modules/analytics` and `progress`.

### Missing pieces named by the plan

- No `apps/api/lib/emitter.ts` (grep for `EventEmitter|emitter` returns nothing).
- No `AttemptId`, `AnswerVO`, `ScoreVO` (only `Score`), no aggregate base class.
- List responses are inconsistent: `GET /attempts/my` returns a bare array;
  `GET /analytics/attempts` returns `{ items, total, page, limit }`.

## Contract changes

| Endpoint   | Change | Justification                     |
| ---------- | ------ | --------------------------------- |
| (none yet) | —      | Pending approval; see Known gaps. |

## Multi-client readiness

| Item                                  | Status | Evidence                                                                                                                                                             |
| ------------------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| All read models are plain JSON        | FAIL   | `StartedAttempt` and `AttemptSummary` are plain JSON, but the grading read path returns `AttemptGrade` built by the aggregate and dates are `Date` until serialised. |
| All list endpoints are paginated      | FAIL   | `GET /attempts/my` returns a bare array; `GET /analytics/students/:id/attempts` returns a bare array.                                                                |
| Auth is actorId at handler boundary   | FAIL   | Handlers receive `c.get('profile')` (a `ProfileSnapshot` object).                                                                                                    |
| No cookie/CSRF imports in handlers    | FAIL   | `apps/api/core/controller/base.controller.ts` imports `hono/cookie`; no command/query handler exists yet.                                                            |
| No browser-only fields in read models | PASS   | No cookie/UI fields in attempt read types.                                                                                                                           |
| No /v2 routes added                   | PASS   | Route tree in `apps/api/routes/index.ts` has no version prefix.                                                                                                      |
| No mobile scaffolding added           | PASS   | `apps/mobile/` already exists (Expo app); no new scaffolding added by this migration.                                                                                |

## Package layers

```
packages/shared      primitives only: literal tuples, zod DTO schemas, pagination, CQRS contracts
packages/domain      aggregates, value objects, events, domain state types (imports shared)
packages/contracts   read models and API shapes (imports shared; never imported by domain)
apps/*               HTTP, React, Expo (import all three)
```

`app-domain` has no import from `app-contracts` (checked with grep). `app-contracts` imports only `app-shared`.

## Phase gates

### PHASE 6 GATE REPORT (contracts layer)

**Status:** PASS

- New package `packages/contracts` (`app-contracts`) with `modules/catalog/catalog.types.ts` and `modules/enrollment/enrollment.types.ts`.
- `AssignmentType` moved to `packages/shared/literals.ts` as a primitive union, so the domain aggregate and the contracts both use one definition.
- `packages/domain` no longer holds read models: `modules/catalog/index.ts` and `modules/enrollment/index.ts` export aggregates, events and value objects only.
- 54 files had imports re-pointed at `app-contracts`; 6 type-only imports were fixed to value imports for the literal tuples.
- `app-contracts` added to the tsconfig paths (root, mobile) and to the dependencies of api, web, mobile and frontend.
- Tests: `bun test` → 488 pass, 26 skip, 0 fail.
- Typecheck: `apps/api`, `packages/frontend`, `apps/mobile` → exit 0. `apps/web` → only the pre-existing `ai-drafts.tsx` error.

### PHASE 7 GATE REPORT (missing pieces of the module shape)

**Status:** PASS

A file-by-file read of `packages/domain`, `packages/shared` and `packages/contracts` found four gaps against the `hono_backend` module shape. All four are now filled.

| Gap                                     | File added                                                                                                     |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| No write port for the attempt aggregate | `modules/attempt/ports/i-quiz-attempt.repository.ts` (`FindByIdOrThrow`, `FindActiveByStudentAndQuiz`, `Save`) |
| No write port for chapters              | `modules/catalog/ports/i-catalog-chapter.repository.ts`                                                        |
| No write port for assignments           | `modules/catalog/ports/i-quiz-assignment.repository.ts`                                                        |
| No write port for enrollment codes      | `modules/enrollment/ports/i-enrollment-code.repository.ts`                                                     |
| No read models for attempts             | `modules/attempt/read-models/attempt.read-models.ts` (started attempt, progress, response)                     |
| No read models for catalog              | `modules/catalog/read-models/catalog.read-models.ts` (chapter, topic, assignment list, assignment for student) |
| No read models for enrollment           | `modules/enrollment/read-models/enrollment.read-models.ts` (code, verified access)                             |
| Missing generic value objects           | `value-objects/reason.vo.ts`, `effective-date.vo.ts`, `expiration-date.vo.ts`                                  |

Details:

- `DateVO` gained a `skipValidation` flag, the same way `StringVO` has one, so stored dates rehydrate without the future check.
- `Reason` is 3 to 500 characters. `EffectiveDate` cannot be in the future. `ExpirationDate` must be in the future, and reports `isExpired` and `remainingDays`.
- Read models are plain interfaces. No class, no method, no import from the aggregate. A test round-trips two of them through JSON.
- Ports follow the plan: three methods, one load, one change, one save.
- Domain read models and contracts are different things and stay apart: domain read models are computed by domain reports (analytics, progress) and can use domain types; `packages/contracts` holds the API payloads the clients receive. Domain imports nothing from contracts.
- Tests: `bun test` → 500 pass, 26 skip, 0 fail.
- Typecheck: `apps/api`, `packages/frontend`, `apps/mobile` → exit 0.

Still open at the end of Phase 7 (blocked on the apps/api step, which the plan keeps last):

- No SQL implementation of the four new ports. The repositories live in `apps/api`.
- No command handler and no query handler in `apps/api` for the aggregates.
- `apps/api` still reads its own tables directly. The aggregates are not wired in yet.

### PHASE 8 GATE REPORT (naming and type rules enforced)

**Status:** PASS

Rule now enforced in every domain module:

| File                           | Holds                                                                  |
| ------------------------------ | ---------------------------------------------------------------------- |
| `*.types.ts`                   | Domain state and domain rules only. What the aggregate needs.          |
| `read-models/*.read-models.ts` | What a reader receives. Plain data, string dates, no method, no class. |
| `value-objects/*.vo.ts`        | Validated values, `create` checks and `rehydrate` skips.               |
| `ports/i-*.repository.ts`      | Store interface, three methods.                                        |
| `events/*.event.ts`            | One event per state change.                                            |

Moved in this phase:

| Name                                                                                                                                                       | From                           | To                                               |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | ------------------------------------------------ |
| `AttemptSummary`                                                                                                                                           | `attempt/attempt.types.ts`     | `attempt/read-models/attempt.read-models.ts`     |
| `ResponseFact`, `GroupStat`, `ConceptStat`, `StudentTotals`, `StudentReport`, `StudentListItem`, `AdminAttemptListItem`, `ClassOverview`, `CategoryLookup` | `analytics/analytics.types.ts` | `analytics/read-models/analytics.read-models.ts` |
| `SubjectProgress`, `MidtermProgress`, `StudentProgress`                                                                                                    | `progress/progress.types.ts`   | `progress/read-models/progress.read-models.ts`   |
| `ProfileSnapshot`                                                                                                                                          | `profile/profile.types.ts`     | `profile/read-models/profile.read-models.ts`     |
| `AnswerVO` file                                                                                                                                            | `value-objects/answer.vo.ts`   | `value-objects/attempt-answer.vo.ts`             |

Left in `*.types.ts` on purpose: `AttemptState`, `ExamPolicy`, `AttemptGrade`, `GradedResponse`, `AttemptStatus`, `SubmittedAnswer`, `AttemptQuestionSnapshot` (attempt); `GapLevel` (analytics); `ProgressInputs` (progress); `Role`, `ROLES`, `AuthSession` (profile); the question bank shapes (quiz, they hold the answers).

No import broke, because each module barrel re-exports both `*.types` and `read-models`.

Tests: `bun test` → 500 pass, 26 skip, 0 fail. Typecheck: api, frontend, mobile → exit 0.

### PHASE 9 GATE REPORT (no type files in the domain, no dead code in shared)

**Status:** PASS

Rule: the domain has no `*.types.ts` file. State sits with the aggregate that owns it. A reader shape sits in `read-models/`. A literal sits in `packages/shared/literals.ts`.

| Deleted file                   | Where its content went                                                                                                                                                                                                                                     |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `attempt/attempt.types.ts`     | `attempt/attempt.aggregate.ts`: `AttemptState`, `ExamPolicy`, `AttemptQuestionSnapshot`, `SubmittedAnswer`, `GradedResponse`, `ConceptResult`, `DifficultyResult`, `QuestionKindResult`, `AttemptGrade`. `AttemptStatus` re-exported from shared literals. |
| `quiz/quiz.types.ts`           | renamed `quiz/question-bank.ts`                                                                                                                                                                                                                            |
| `analytics/analytics.types.ts` | `GapLevel` moved into `analytics/analytics.report.ts`                                                                                                                                                                                                      |
| `progress/progress.types.ts`   | `ProgressInputs` moved into `progress/progress.report.ts`                                                                                                                                                                                                  |
| `profile/profile.types.ts`     | `AuthSession` moved into `profile/ports/i-profile-repository.ts`; `Role` and `ROLES` come from shared literals                                                                                                                                             |

Shared cleanup:

| Change                                                            | Reason                                                                                                                                     |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Deleted `packages/shared/dtos/` (20 files)                        | No file in the repo imported any of them. They were shop-template leftovers: money, rating, color, icon, clerk id, image, alt, phone, url. |
| Deleted `packages/shared/types/quiz-blueprint.types.ts`           | Dead duplicate; the frontend defines its own `QuizBlueprint`.                                                                              |
| Moved `types/api-response.types.ts`                               | It describes the wire format, so it now lives in `packages/contracts/modules/http/api-response.types.ts`.                                  |
| Moved the question bank schema to `request-dtos/question-bank.ts` | A zod schema was in the domain. The domain package no longer depends on `zod` at all.                                                      |
| `UserRoleSchema` reads `ROLES`                                    | The role list has one source.                                                                                                              |
| `ATTEMPT_STATUSES` added to literals                              | The attempt status had two sources.                                                                                                        |

Checks: no `*.types.ts` in `packages/domain` (find), no `zod` import in `packages/domain` (grep), `bun test` → 500 pass, 0 fail, `apps/api`, `packages/frontend`, `apps/mobile` typecheck → exit 0.

### PHASE 10 GATE REPORT (layout matched to hono_backend)

**Status:** PASS, with one open item.

Read the reference repo `hono_backend` (`packages/shared`, `packages/domain`, `packages/contracts`) and copied its layout.

| Reference rule                                                             | Our state now                                                                       |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `shared/index.ts` exports `dtos`, `request-dtos`, `types`                  | yes, minus `dtos`                                                                   |
| `shared/request-dtos/<module>/<name>.dto.ts` + `index.ts`                  | done for attempt, user, analytics, enrollment, progress, quiz, pagination, settings |
| `shared/types/api-response.types.ts`                                       | back in shared                                                                      |
| `shared/types/responses-read-models/*.response-read-model.ts` + `index.ts` | added: attempt, catalog, enrollment, profile, analytics, progress                   |
| `domain/modules/<m>/{aggregate,events,ports,index}`                        | yes, and no `*.types.ts`                                                            |
| `contracts/modules/<m>/index.ts`                                           | catalog, enrollment                                                                 |

Read models now sit in one place, `packages/shared/types/responses-read-models/`. A domain module barrel re-exports them by name, so `app-domain` imports keep working. The domain imports no contracts and no client shape.

Fixed in Phase 11: `request-dtos/catalog` is now one file per DTO.

Tests: `bun test` → 500 pass, 26 skip, 0 fail. Typecheck: api, frontend, mobile → exit 0.

### PHASE 11 GATE REPORT (request DTOs split per file)

**Status:** PASS

`packages/shared/request-dtos/catalog/` went from one 630-line file to 15 files, one per DTO, like the reference repo.

| File                      | Lines | Holds                                                                                            |
| ------------------------- | ----- | ------------------------------------------------------------------------------------------------ |
| `catalog-fields.ts`       | 141   | Shared field rules: `weight`, `position`, `booleanQuery`, option normalisation, `refineQuestion` |
| `catalog-import.dto.ts`   | 137   | `CatalogImportDTOSchema` and the nested import shapes                                            |
| `assignment.dto.ts`       | 82    | Quiz and file assignment create and update                                                       |
| `question.dto.ts`         | 67    | Question create, update, bulk, list and bulk delete                                              |
| `midterm.dto.ts`          | 37    | Midterm create, update, list                                                                     |
| `quiz-scope-query.dto.ts` | 29    | Scope, classroom select, catalog query                                                           |
| `question-import.dto.ts`  | 25    | `ImportQuestionSchema`                                                                           |
| `semester.dto.ts`         | 25    | Semester create and update                                                                       |
| `class.dto.ts`            | 23    | Class create, update, assign subject                                                             |
| `topic.dto.ts`            | 22    | Topic create, update, list                                                                       |
| `chapter.dto.ts`          | 21    | Chapter create, update, list                                                                     |
| `subject.dto.ts`          | 19    | Subject create and update                                                                        |
| `pagination-query.dto.ts` | 13    | Offset `PaginationQuerySchema`                                                                   |
| `content.dto.ts`          | 11    | Content link and upload                                                                          |
| `index.ts`                | 15    | Barrel                                                                                           |

One new file, `request-dtos/literals.dto.ts`, now holds the taxonomy schemas (`QuestionKindSchema`, `QuestionTypeSchema`, `DifficultyLevelSchema`, `DifficultyModeSchema`, `GradingStatusSchema`). The catalog barrel re-exports it, so `from '../catalog'` still works for the attempt and quiz modules.

No import changed outside the shared package: `app-shared/request-dtos/catalog` resolves to the new barrel.

Checks: `bun test` → 500 pass, 26 skip, 0 fail. `apps/api`, `packages/frontend`, `apps/mobile` typecheck → exit 0.

### PHASE 12 GATE REPORT (DTO style: primitives and camelCase names)

**Status:** PASS

Every request DTO now uses the shared primitives, and every DTO name follows the reference style.

Naming:

| Before                    | After                |
| ------------------------- | -------------------- |
| `SemesterCreateDTOSchema` | `semesterCreateDto`  |
| `SemesterCreateDTO`       | `semesterCreateType` |
| `StartAttemptDTOSchema`   | `startAttemptDto`    |

A codemod renamed 76 identifiers in 80 files across `apps` and `packages`.

Primitives in `packages/shared/dtos/` (used by the DTOs, imported as `../../dtos`): `idSchema`, `optionalIdSchema`, `stringIdSchema`, `reasonSchema`, `optionalReasonSchema`, `nameSchema`, `titleSchema`, `optionalTitleSchema`, `descriptionSchema`, `emailSchema`, `urlSchema`, `booleanSchema`, `dateSchema`, `dateTimeSchema`, `searchSchema`, `coerceIntSchema`, `positiveIntSchema`, `positiveNumberSchema`, `codeSchema`, `slugSchema`, `codeInputSchema`, `tokenSchema`, `feedbackSchema`, `roleSchema`.

Example, in the reference style:

```ts
import { z } from 'zod';
import { booleanSchema, codeSchema, idSchema, nameSchema } from '../../dtos';

export const classCreateDto = z.object({
  code: codeSchema,
  name: nameSchema,
  semesterId: idSchema,
});

export type classCreateType = z.infer<typeof classCreateDto>;
```

Five DTO files use primitives through their parts and not directly: `submit-attempt.dto.ts`, `security-settings.dto.ts`, `update-security-settings.dto.ts`, `email-domain.dto.ts`, `question-bank.dto.ts`. Each one composes other DTO files or carries a rule that has no shared primitive yet.

Checks: `bun test` → 500 pass, 26 skip, 0 fail. `apps/api`, `packages/frontend`, `apps/mobile` typecheck → exit 0.

### PHASE 13 GATE REPORT (platform adapters live in the frontend package)

**Status:** PASS

Rule: the web app and the mobile app never write platform logic. The logic lives in `packages/frontend/adapters` as a web file and a native file. Each app only supplies its platform pieces.

| Moved from `apps/mobile/src/lib/adapters/`         | Now in `packages/frontend/adapters/`                                                   |
| -------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `mobile-storage.ts` (SQLite store logic)           | `storage/storage-adapter.native.ts`: `createNativeStorageAdapter(store)`               |
| `mobile-auth.ts` (profile cache, token, events)    | `auth/auth-adapter.native.ts`: `createNativeAuthAdapter(storage)`                      |
| `mobile-theme.ts` (mode, system scheme, listeners) | `theme/theme-adapter.native.ts`: `createNativeThemeAdapter(storage, bindings)`         |
| API base URL rules in `register.ts`                | `lib/api-base-url.ts`: `normalizeApiBaseUrl`, `resolveApiBaseUrl`, `isLoopbackBaseUrl` |

`packages/frontend` imports no Expo or React Native module. The native files take the platform pieces as parameters:

- `SyncKeyValueStore`: `getItemSync`, `setItemSync`, `removeItemSync`.
- `NativeThemeBindings`: `getColorScheme`, `setColorScheme`, `addChangeListener`.

What is left in the mobile app:

| File                | Lines | Does                                           |
| ------------------- | ----- | ---------------------------------------------- |
| `mobile-storage.ts` | 9     | passes `expo-sqlite/kv-store`                  |
| `mobile-auth.ts`    | 12    | passes the mobile storage                      |
| `mobile-theme.ts`   | 22    | passes NativeWind and `Appearance`             |
| `register.ts`       | 47    | sets the base URL and wires the three adapters |

Checks: `bun test` → 500 pass, 26 skip, 0 fail. `apps/api`, `packages/frontend`, `apps/mobile` typecheck → exit 0.

### PHASE 14 GATE REPORT (boundaries and dead code)

**Status:** PASS

Boundary rule: all package code stays in `packages/`. No package file is under `apps/` or the repository root. `apps/mobile/src/lib/adapters/` holds app bindings only (8 to 51 lines each) that pass a platform object to a factory in `app-frontend`.

Dead code removed in this phase:

| Removed                                                                                                                                           | Why                                                                     |
| ------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `shared/dtos/email-schema.ts`, `url-schema.ts`, `positive-number-schema.ts`                                                                       | No DTO used them                                                        |
| `emailSchema`, `urlSchema`, `positiveNumberSchema`, `positiveIntSchema`, `optionalNameSchema`, `optionalTitleSchema`, `optionalDescriptionSchema` | No caller                                                               |
| `shared/types/responses-read-models/catalog.response-read-model.ts`, `enrollment.response-read-model.ts`                                          | No caller                                                               |
| `StartedAttemptReadModel`, `AttemptQuestionReadModel`, `AttemptAnswerReadModel`, `AttemptProgressReadModel`, `AttemptResponseReadModel`           | No caller                                                               |
| `domain/value-objects/reason.vo.ts`, `effective-date.vo.ts`, `expiration-date.vo.ts`                                                              | No aggregate used them                                                  |
| `shared/types/pagination.types.ts`                                                                                                                | No caller; `PaginationMeta` in `api-response.types.ts` is the one shape |
| 12 tests for the removed value objects                                                                                                            | They tested deleted code                                                |

Kept because they are used: `AttemptSummary`, `ProfileSnapshot`, `ResponseFact`, the analytics and progress report shapes, `PagedResult` and `Query` in `cqrs.types.ts`, the action value objects (`ActionInfoVO`, `DeleteInfoVO`, `BlockInfoVO`, `BanInfoVO`), `BaseQueryVO`.

Checks: `bun test` → 488 pass, 26 skip, 0 fail (514 tests, 69 files). `apps/api`, `packages/frontend`, `apps/mobile` typecheck → exit 0.

Known rule breaks that wait for the API step:

- `request-dtos/catalog.ts` is one 630-line file holding eight modules. It needs a split into one file per module.
- `request-dtos/settings.ts` exports `SecuritySettings`, a response shape. It belongs in contracts, but `apps/api` and the web app import it from `app-shared`.
- `attempt/ports/i-attempt-repository.ts` has 13 methods. It is the admin and history port; `IQuizAttemptRepository` is the three-method student write port. It needs a split or a read-model query service.

### PHASE 5 GATE REPORT (quiz assignment aggregate)

**Status:** PASS

- Files created: `modules/catalog/quiz-assignment.aggregate.ts`, `AttemptLimit`, 3 events, 27 tests.
- Files modified: `modules/catalog/index.ts` and the catalog events barrel.
- Rules: file assignments need a future deadline, hold no questions and no attempts; quizzes allow 1–50 attempts or null for the global policy; targeting is class-wide or an explicit student list, never both.
- Tests: `bun test packages/domain/__tests__/quiz-assignment.test.ts` → 27 pass, 0 fail.
- Typecheck: `apps/api` → exit 0.
- No API or web file changed.

### PHASE 4 GATE REPORT (enrollment code aggregate)

**Status:** PASS

- Files created: `modules/enrollment/enrollment-code.aggregate.ts`, 1 value object, 4 events + barrel, 20 tests.
- Files modified: `modules/enrollment/index.ts`, `value-objects/string.vo.ts` (a `skipValidation` flag for `rehydrate`).
- Rules: one event per state change; `rehydrate` skips validation; one generic error message for every failed use.
- Tests: `bun test packages/domain` → 159 pass, 0 fail.
- Typecheck: `apps/api` → exit 0.
- No API or web file changed.

### PHASE 3 GATE REPORT (catalog chapter aggregate)

**Status:** PASS

- Files created: `modules/catalog/catalog-chapter.aggregate.ts`, 3 value objects, 4 events + barrel, and `__tests__/catalog-chapter.test.ts`.
- Files modified: `modules/catalog/index.ts` (barrel).
- Rules: one event per state change; `rehydrate` validates nothing and raises nothing; `topics` and `snapshot` return copies.
- Tests: `bun test packages/domain/__tests__/catalog-chapter.test.ts` → 16 pass, 0 fail.
- Typecheck: `apps/api`, `packages/frontend`, `apps/mobile` → exit 0.
- No API or web file changed.

### PHASE 2 GATE REPORT (attempt aggregate)

**Status:** PASS

- `Attempt` now extends `AggregateRoot` and adds `create`, `rehydrate`, `recordAnswer`, `expire`, `answersSnapshot`; `start` and `restore` stay as the old names for the same methods.
- Events: `AttemptStartedEvent` once on create, one `AnswerRecordedEvent` per answer, one `AttemptSubmittedEvent` on submit, one `AttemptExpiredEvent` on expire.
- No route or API file was changed in this phase.
- Tests: `bun test packages/domain` → 123 pass, 0 fail.
- Typecheck: `apps/api`, `packages/frontend`, `apps/mobile` → exit 0.

### PHASE 1c GATE REPORT (shared → domain move)

**Status:** PASS

- `packages/shared/catalog/` and `packages/shared/bank/` are gone. `packages/shared` now holds only primitives: `dtos/`, `lib/`, `request-dtos/`, `types/`, and `literals.ts`.
- Feature types live in domain modules: `modules/catalog/catalog.types.ts`, `modules/enrollment/enrollment.types.ts`, `modules/quiz/question-bank.schema.ts`.
- 99 files had their imports re-pointed at `app-domain` (207 import statements).
- `packages/domain` now depends on `zod` for the bank schema; `app-shared` stays the only shared package, so the direction is domain → shared (same as `hono_backend`).
- Typecheck: `apps/api`, `apps/mobile`, `packages/frontend` all exit 0. `apps/web` shows only the pre-existing `ai-drafts.tsx` error.
- Tests: `bun test` → 407 pass, 26 skip, 0 fail (after one test fix).

### PHASE 1 GATE REPORT

**Status:** PASS

- Files created: `packages/domain/events/i-event.ts`, `modules/attempt/value-objects/{attempt-id,answer}.vo.ts`, `modules/attempt/events/{attempt-started,answer-recorded,attempt-submitted,attempt-expired}.event.ts`, `__tests__/attempt-value-objects.test.ts`, `SAFE_FILES.md`.
- Files modified: `packages/domain/index.ts`, `packages/domain/modules/attempt/index.ts`, `packages/domain/value-objects/score.vo.ts`.
- Tests: `bun test packages/domain/__tests__/attempt-value-objects.test.ts` → 14 pass, 0 fail.
- Typecheck: `bun run --cwd apps/api typecheck` → exit 0.

### PHASE 1b GATE REPORT (base kit)

**Status:** PASS

- Files created: 19 (see the table above: aggregate root, event bus, 9 base value objects, value-objects barrel, base repository ports, shared CQRS types, shared pagination types, cursor pagination DTO, base-kit tests).
- Files modified: `packages/domain/index.ts`, `packages/shared/types/index.ts`, `packages/shared/request-dtos/index.ts`.
- Files deleted: `apps/api/core/repository/base.repository.ts`, `apps/api/core/services/base.service.ts`, `apps/api/lib/emitter.ts` (added first, removed again so `apps/api` stays untouched).
- Tests: `bun test packages/domain packages/shared` → 103 pass, 0 fail.
- Typecheck: `bun run --cwd apps/api typecheck` → exit 0.

## No-op confirmations

- [x] No events table created
- [x] No outbox table created
- [x] No projection table created
- [x] No `version` field added to aggregate
- [x] No `UnitOfWork` created
- [x] No async event bus added
- [x] No new DB round trip beyond the rehydrate `SELECT`
- [x] No change to `question-selection.ts`

## Decisions log

| Date/Phase      | Decision                                                               | Alternatives considered                            | Why chosen                                                                                                                                                                                                                                        |
| --------------- | ---------------------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-13 / 0  | Report findings before writing code                                    | Start with the aggregate                           | The plan assumes quiz owns attempts and that no aggregate exists. Both are false in this repo, so the target paths need a decision first.                                                                                                         |
| 2026-12-13 / 1  | Put the new domain files under `modules/attempt/`, not `modules/quiz/` | Copy the tree into `modules/quiz/`                 | Attempts already live in `modules/attempt/`. A second aggregate under `modules/quiz/` would be a second source of truth, which the plan forbids (R4). File names follow the plan.                                                                 |
| 2026-12-13 / 1  | Reuse `Score` and export it as `ScoreVO`                               | Write a second score class                         | Analytics and progress already use `Score`; a copy would drift. `Score.create` validates the same way `Score.from` does.                                                                                                                          |
| 2026-12-13 / 1  | Events are plain classes with plain-data payloads and no emitter yet   | Add the emitter now                                | The plan puts emission in the command handlers (Phase 4), so the emitter comes then.                                                                                                                                                              |
| 2026-12-13 / 1  | Base kit lives in `packages/domain` and `packages/shared` only         | Put the emitter and base service in `apps/api` now | The user's rule is: finish DDD/CQRS in the domain and shared packages before any API change. The three API scaffolding files added first were removed again, so `apps/api` has no change from this migration.                                     |
| 2026-12-13 / 1  | `Score` stays, `ScoreVO` is an alias                                   | Copy the class                                     | Avoids two score classes with different rounding.                                                                                                                                                                                                 |
| 2026-12-13 / 1  | Cursor DTO is `CursorPaginationQuerySchema`                            | Reuse the name `PaginationQuerySchema`             | `request-dtos/catalog.ts` already exports an offset schema with that name, and the TypeScript build reported TS2308 for the clash.                                                                                                                |
| 2026-12-13 / 1c | Keep `literals.ts` in `shared`, at the top level                       | Move it to domain                                  | Literal tuples are primitives, and `shared/request-dtos/catalog.ts` builds `z.enum` from them. Moving them to domain would make shared import domain, which reverses the `hono_backend` direction. The feature folder is gone, so the rule holds. |
| 2026-12-13 / 1c | Domain modules own catalog, enrollment and bank types                  | Keep them in shared                                | `shared` must hold primitives only. Only the file paths and imports changed; no type changed.                                                                                                                                                     |
| 2026-12-13 / 2  | `start` and `restore` stay as aliases of `create` and `rehydrate`      | Rename and update every caller                     | The API and analytics call the old names. Aliases keep one code path and avoid an API edit in this phase.                                                                                                                                         |
| 2026-12-13 / 2  | `expire` closes the attempt with `voidedAt` and raises one event       | Add a new `expired` status                         | The database enum has `in_progress` and `submitted` only. A new status needs a migration, and expiry today is already recorded as a void.                                                                                                         |
| 2026-12-13 / 2  | `saveDraft` raises one event per saved answer                          | Keep it event-free                                 | Every state change must raise an event, and a bulk draft save changes several answers.                                                                                                                                                            |
| 2026-12-13 / 3  | Topics live inside the chapter aggregate, not as their own aggregate   | A separate topic aggregate                         | A topic has no life without its chapter, and every rule (order, weights, unique title) is checked across the whole chapter.                                                                                                                       |
| 2026-12-13 / 3  | Removing a topic leaves the other positions as they are                | Renumber the remaining topics                      | Renumbering would raise an event for every later topic and rewrite rows that did not change.                                                                                                                                                      |
| 2026-12-13 / 3  | `rehydrate` skips value-object checks                                  | Build value objects on load                        | Stored rows are trusted, and an old row with a short title or weight above 100 must still load.                                                                                                                                                   |
| 2026-12-13 / 4  | Every failed code use throws the same `ForbiddenError` message         | Tell the user which rule failed                    | A distinct message would let a stranger learn whether a code exists, is spent, or is switched off. The API already uses one message.                                                                                                              |
| 2026-12-13 / 4  | `StringVO` takes a `skipValidation` flag                               | Build rehydrate with `Object.create` tricks        | The base VO must allow stored text that fails today's rules. The flag is explicit and defaults to checking.                                                                                                                                       |
| 2026-12-13 / 4  | A code holds `maxUses: null` for no limit                              | Store `0` for unlimited                            | `null` keeps "no limit" separate from "no uses left", which the API and the UI both rely on.                                                                                                                                                      |
| 2026-12-13 / 5  | One aggregate with a kind flag                                         | Two aggregates, one per kind                       | Both kinds share title, class, subject, deadline, targeting and active state. Only the question and attempt rules differ, so one aggregate with two rule sets avoids a duplicated base.                                                           |
| 2026-12-13 / 5  | `maxAttempts: null` means the global exam policy                       | Store the global number on each quiz               | The admin setting can change later; a stored copy would freeze the old value.                                                                                                                                                                     |
| 2026-12-13 / 5  | File assignments force `paperUploadEnabled` off                        | Keep the flag                                      | A file assignment already receives one student file; a second paper upload would create two submission paths.                                                                                                                                     |
| 2026-12-13 / 6  | Read models live in `packages/contracts`, not in `packages/domain`     | Keep them in domain, as Phase 1c did               | `Semester`, `QuizAssignment`, `PaperSubmission` and the rest describe what a client receives. They are not domain rules, and `hono_backend` keeps them in a separate contracts package.                                                           |
| 2026-12-13 / 6  | `AssignmentType` sits in `packages/shared/literals.ts`                 | Keep it in the contracts package                   | The domain aggregate needs the same two values, and domain must not import contracts. Shared primitives are the only common floor.                                                                                                                |
| 2026-12-13 / 6  | One contracts package, one file per module                             | One file for all contracts                         | A module folder keeps the import path stable and matches the domain module names.                                                                                                                                                                 |

## Known gaps / follow-ups

| Item                                        | Reason deferred                                                                                                                              |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Target file tree does not match the repo    | The prompt puts attempt files under `modules/quiz/`; the repo already has a full `modules/attempt/` domain and API module. Needs a decision. |
| `answers` JSONB column required by the plan | The repo stores drafts in `attempts.draft_answers` and graded evidence in `attempt_responses` via `submit_attempt`. Needs a decision.        |
| No expire route exists                      | Expiry happens inside `start()` / `getActive()`. Needs a decision.                                                                           |
| `IAttemptRepository` has 12 methods         | Analytics and admin review depend on list/extend/void/review. Shrinking it is a cross-module change.                                         |
| List pagination                             | Needs web/mobile call-site updates in the same change.                                                                                       |
| "Every module" scope                        | The user asked for all modules, not only quiz. Order and exclusions need approval.                                                           |
