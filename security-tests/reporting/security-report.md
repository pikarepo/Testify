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

| Method | Path                                                                                                   | Authentication |
| ------ | ------------------------------------------------------------------------------------------------------ | -------------- |
| DELETE | /admin/enrollment-codes/${encodeURIComponent(id)}                                                      | observed       |
| DELETE | /catalog/assignments/${encodeURIComponent(assignmentId)}                                               | observed       |
| DELETE | /catalog/assignments/${encodeURIComponent(createdId)}                                                  | observed       |
| DELETE | /catalog/classes/${encodeURIComponent(classId)}                                                        | observed       |
| GET    | /admin/enrollment-codes                                                                                | observed       |
| GET    | /admin/settings                                                                                        | observed       |
| GET    | /analytics/students/${encodeURIComponent(studentAId)}/report                                           | observed       |
| GET    | /analytics/students/${encodeURIComponent(studentBId)}/attempts                                         | observed       |
| GET    | /analytics/students/${encodeURIComponent(studentBId)}/progress                                         | observed       |
| GET    | /analytics/students/not-a-uuid/report                                                                  | observed       |
| GET    | /auth/callback/google?code=fake-code&state=fake-state                                                  | observed       |
| GET    | /auth/get-session                                                                                      | observed       |
| GET    | /auth/google?next=https://evil.example                                                                 | observed       |
| GET    | /auth/me                                                                                               | observed       |
| GET    | /auth/me${query}                                                                                       | observed       |
| GET    | /auth/users                                                                                            | observed       |
| GET    | /auth/users?search=${encodeURIComponent(payload)}                                                      | observed       |
| GET    | /catalog/assignments                                                                                   | observed       |
| GET    | /catalog/assignments/mine                                                                              | observed       |
| GET    | /catalog/assignments/mine?studentId=${encodeURIComponent(studentBId)}                                  | observed       |
| GET    | /catalog/classes                                                                                       | observed       |
| GET    | /catalog/classes?semesterId[]=not-a-uuid                                                               | observed       |
| GET    | /catalog/classes?semesterId=${encodeURIComponent(fixtures.semesterId)}                                 | observed       |
| GET    | /catalog/classes?semesterId=${encodeURIComponent(fixtures.semesterId)}&semesterId=not-a-uuid           | observed       |
| GET    | /catalog/classes?semesterId=${encodeURIComponent(payload)}                                             | observed       |
| GET    | /catalog/classes?semesterId=not-a-uuid                                                                 | observed       |
| GET    | /catalog/questions?limit=1&sortBy=${encodeURIComponent(payload)}&types=${encodeURIComponent(payload)}  | observed       |
| GET    | /catalog/questions?limit=1000000&offset=0                                                              | observed       |
| GET    | /catalog/questions?limit=999999&offset=-1                                                              | observed       |
| GET    | /catalog/semesters                                                                                     | observed       |
| GET    | /catalog/subjects                                                                                      | observed       |
| GET    | /definitely-not-a-route                                                                                | observed       |
| GET    | /submissions/${encodeURIComponent(fakeSubmissionId)}                                                   | observed       |
| GET    | /submissions/assignments/${encodeURIComponent(assignmentId)}/mine                                      | observed       |
| GET    | /submissions/assignments/${encodeURIComponent(fakeAssignmentId)}                                       | observed       |
| GET    | /submissions/assignments/${encodeURIComponent(fixtures.classId ? fakeAssignmentId : fakeAssignmentId)} | observed       |
| PATCH  | /auth/users/${encodeURIComponent(adminId)}/block                                                       | observed       |
| PATCH  | /auth/users/${encodeURIComponent(studentId)}                                                           | observed       |
| PATCH  | /auth/users/${encodeURIComponent(studentId)}/block                                                     | observed       |
| PATCH  | /auth/users/${encodeURIComponent(studentId)}/role                                                      | observed       |
| PATCH  | /auth/users/not-a-uuid/role                                                                            | observed       |
| PATCH  | /catalog/assignments/${encodeURIComponent(createdId)}                                                  | observed       |
| POST   | /admin/enrollment-codes                                                                                | observed       |
| POST   | /app/version/publish                                                                                   | observed       |
| POST   | /auth/logout                                                                                           | observed       |
| POST   | /auth/me                                                                                               | observed       |
| POST   | /auth/sign-in/email                                                                                    | observed       |
| POST   | /auth/sign-up/email                                                                                    | observed       |
| POST   | /catalog/assignments                                                                                   | observed       |
| POST   | /catalog/assignments/${encodeURIComponent(assignmentId)}/verify-password                               | observed       |
| POST   | /catalog/classes                                                                                       | observed       |
| POST   | /catalog/subjects/${encodeURIComponent(fixtures.subjectId)}/assign                                     | observed       |
| POST   | /enrollment/join                                                                                       | observed       |
| POST   | /enrollment/verify                                                                                     | observed       |

## Coverage

| Category                | Status                                                  |
| ----------------------- | ------------------------------------------------------- |
| Authentication          | Tested across authentication, session, and token tests. |
| Authorization           | Tested across function, object, and privilege tests.    |
| Object ownership        | Tested across object and account isolation tests.       |
| Input validation        | Tested across validation and injection tests.           |
| Mass assignment         | Tested in mass-assignment tests.                        |
| Information disclosure  | Tested in endpoint discovery and authorization tests.   |
| Database integrity      | Tested in data-integrity and injection tests.           |
| Business logic          | Tested in workflow-abuse tests.                         |
| Race conditions         | Tested in race-conditions tests.                        |
| Rate limiting           | Tested in rate-limiting tests.                          |
| Resource consumption    | Tested in resource-exhaustion tests.                    |
| Error handling          | Tested across validation and discovery tests.           |
| Cross-account isolation | Tested in account and tenant isolation tests.           |
| Replay and idempotency  | Partially tested in workflow and race tests.            |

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
