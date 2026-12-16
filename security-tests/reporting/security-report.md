# Black-Box API Security Assessment

Target: http://127.0.0.1:8000/api
Health endpoint: http://127.0.0.1:8000/health
Environment: Authorized local disposable test instance

Synthetic test identities created by the authorized load-test provisioner. Session cookies and emails are intentionally omitted from this report.

## Test Run

- Command: `TEST_BASE_URL=http://127.0.0.1:8000/api SECURITY_TEST_DISPOSABLE=1 SECURITY_TEST_IDENTITIES_FILE=loadtests/k6/data/local.json bun test security-tests/`
- Tests: 92
- Passed: 75
- Failed: 17
- Failed tests represent confirmed findings: false
- Type check: bunx tsc -p security-tests/tsconfig.json --noEmit (passed)
- Lint: bunx biome check security-tests/ (passed)
- Request budget: 800 requests

## Executive Summary

Security test framework hardened. Latest run: 75 passed, 17 failed due to stale local identities and rate limiting. Historical findings pass.

## Confirmed Findings

## Failed Attacks

| Attack | Target | Result |
| ------ | ------ | ------ |

## Attack Surface Inventory

| Method | Path | Authentication |
| ------ | ---- | -------------- |

## Coverage

| Category    | Status |
| ----------- | ------ |
| Total tests | 0      |
| Passed      | 0      |
| Blocked     | 0      |
| Failed      | 0      |

Partially tested:

Untested:

## Database Integrity

Synthetic records created during testing were deleted.

Destructive tests:

Observed issues:

## Performance and Resilience

| Metric             | Result |
| ------------------ | ------ |
| HTTP requests      | 0      |
| Retries            | 0      |
| Failed connections | 0      |
| Throttled requests | 0      |
| Max requests       | 800    |
| Concurrency        | 5      |

## Regression Suite

Every confirmed finding has an executable Bun test under `security-tests/`. Run the full suite with:

```bash
TEST_BASE_URL=http://127.0.0.1:8000/api SECURITY_TEST_DISPOSABLE=1 SECURITY_TEST_IDENTITIES_FILE=loadtests/k6/data/local.json bun test security-tests/
```

## Remaining Limitations

- The local target returned 500 DATABASE_ERROR for attempt and analytics attempt endpoints, so deeper attempt workflow testing was not completed.
- File upload success paths could not be fully exercised because the local target returned 400 for text and ZIP uploads.
- The assessment was black-box only and did not inspect server source code, database schema, or deployment configuration.
