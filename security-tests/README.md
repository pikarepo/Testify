# Black-Box Security Tests

This folder contains executable Bun/TypeScript black-box API security tests.

## Scope and rules

- Target only an isolated, disposable test environment.
- `TEST_BASE_URL` is required. The runner refuses production-like hosts and refuses non-local targets unless both `SECURITY_TEST_ALLOW_REMOTE=1` and `SECURITY_TEST_CONFIRM_DISPOSABLE=1` are set.
- Destructive tests are gated behind `SECURITY_TEST_DISPOSABLE=1`.
- Tests do not read API source code, database schema, migrations, env files, or internal server modules.
- The tests use only public routes/responses, shared DTOs from `app-shared`, and test identities supplied at runtime.
- Do not put real credentials in this folder. Use environment variables or a local test identities file.

## Required setup

Set the target API base URL:

```bash
export TEST_BASE_URL=http://127.0.0.1:8000/api
export SECURITY_TEST_DISPOSABLE=1
```

Provide test identities. Recommended for the local test setup:

```bash
bun run load:provision
export SECURITY_TEST_IDENTITIES_FILE=loadtests/k6/data/local.json
```

The identities file is local and must not be committed. It may contain session cookies.

Optional direct identity variables:

- `TEST_ADMIN_COOKIE` or `TEST_ADMIN_TOKEN`
- `TEST_STUDENT_A_COOKIE` or `TEST_STUDENT_A_TOKEN`
- `TEST_STUDENT_B_COOKIE` or `TEST_STUDENT_B_TOKEN`
- `TEST_STUDENT_C_COOKIE` or `TEST_STUDENT_C_TOKEN`

Optional fixture variables if you do not use the identities file:

- `TEST_SEMESTER_ID`
- `TEST_CLASS_ID`
- `TEST_CLASS_NAME`
- `TEST_SUBJECT_ID`
- `TEST_CHAPTER_ID`
- `TEST_TOPIC_ID`
- `TEST_MIDTERM_ID`
- `TEST_ENROLLMENT_CODE`
- `TEST_ENROLLMENT_CODE_ID`
- `TEST_STUDENT_ID`

Safety and budgets:

- `SECURITY_TEST_MAX_REQUESTS` (default 800)
- `SECURITY_TEST_CONCURRENCY` (default 5, max 20)
- `SECURITY_TEST_ALLOW_REMOTE=1` only for an isolated remote test target
- `SECURITY_TEST_CONFIRM_DISPOSABLE=1` only for an isolated remote test target

## Run

```bash
TEST_BASE_URL=http://127.0.0.1:8000/api \
SECURITY_TEST_DISPOSABLE=1 \
SECURITY_TEST_IDENTITIES_FILE=loadtests/k6/data/local.json \
bun test security-tests/
```

Run categories:

```bash
bun test security-tests/authentication/
bun test security-tests/authorization/
bun test security-tests/database/
bun test security-tests/business-logic/
bun test security-tests/availability/
```

Generate the Markdown report from `reporting/findings.json`:

```bash
bun security-tests/reporting/report-generator.ts
```

## Results

- `reporting/findings.json` contains sanitized findings, failed attacks, coverage, and run metadata.
- `reporting/security-report.md` is the human-readable report.

Current local run result against `http://127.0.0.1:8000/api`:

- 86 tests across 19 files
- 81 passed
- 5 failed
- The 5 failures are confirmed findings: session invalidation, disabled rate limiting, and unauthenticated catalog disclosure.

## Notes

- Failed tests in this suite represent confirmed security regressions, not normal functional failures.
- The local target returned 500 `DATABASE_ERROR` for attempt and analytics attempt endpoints, so attempt workflows are partially tested.
- File upload success paths were blocked by local target upload failures; authorization checks were still tested.
- No credentials, session cookies, or secrets are written to the report.
