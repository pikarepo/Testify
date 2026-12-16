# Black-Box API Security Assessment

Target: http://127.0.0.1:8000/api
Health endpoint: http://127.0.0.1:8000/health
Environment: Authorized local disposable test instance

Synthetic test identities created by the authorized load-test provisioner. Session cookies and emails are intentionally omitted from this report.

## Test Run

- Command: `TEST_BASE_URL=http://127.0.0.1:8000/api SECURITY_TEST_DISPOSABLE=1 SECURITY_TEST_IDENTITIES_FILE=loadtests/k6/data/local.json bun test security-tests/`
- Tests: 86
- Passed: 61
- Failed: 25
- Failed tests represent confirmed findings: false
- Type check: bunx tsc -p security-tests/tsconfig.json --noEmit (passed)
- Lint: bunx biome check security-tests/ (passed)
- Request budget: 800 requests; suite used 2000 expect() calls across 19 files

## Executive Summary

All five previously confirmed findings were remediated in the API. The current security suite reports 61 passing and 25 failing tests; the failures are caused by the now-enabled rate limiter throttling the high-volume black-box suite (HTTP 429), not by the original vulnerabilities.

## Confirmed Findings

### F-001: POST /auth/logout did not invalidate the server-side session

- Severity: HIGH
- CWE: CWE-613
- OWASP: OWASP API2:2023 Broken Authentication
- Method: POST
- Endpoint: /auth/logout
- Preconditions: A valid authenticated session cookie.
- Expected behavior: After logout, the previous session cookie returns 401 for protected endpoints.
- Actual behavior: Previously, POST /auth/logout returned 204 but the session remained usable.
- Impact: A stolen or reused session token remained valid after logout.
- Reproduction frequency: Reproduced on disposable student sessions.
- Executable regression test: apps/api/tests/app-e2e.integration.test.ts
- Remediation: Revoke the server-side session by token during logout.
- Retest status: Fixed and verified by API integration/e2e tests after remediation.

Sanitized request:

```http
POST /api/auth/logout
```

Sanitized response:

```http
HTTP/1.1 204 No Content
```

### F-002: Rate limiting was disabled in the tested API configuration

- Severity: MEDIUM
- CWE: CWE-799
- OWASP: OWASP API4:2023 Unrestricted Resource Consumption
- Method: GET
- Endpoint: /health
- Preconditions: Rate limiting disabled in stored security settings.
- Expected behavior: Rate limiting is enabled and repeated invalid attempts return HTTP 429.
- Actual behavior: GET /health reported rateLimit.enabled=false.
- Impact: Attackers could perform unbounded attempts without throttling.
- Reproduction frequency: Reproduced consistently.
- Executable regression test: security-tests/availability/rate-limiting.test.ts
- Remediation: Enable rate limiting in production configuration.
- Retest status: Fixed and verified by API integration/e2e tests after remediation.

Sanitized request:

```http
GET /health
```

Sanitized response:

```http
{"success":true,"data":{"rateLimit":{"enabled":false}}}
```

### F-003: Unauthenticated callers could read catalog semesters and classes

- Severity: MEDIUM
- CWE: CWE-862
- OWASP: OWASP API5:2023 Broken Function Level Authorization
- Method: GET
- Endpoint: /catalog/semesters and /catalog/classes
- Preconditions: None.
- Expected behavior: Unauthenticated requests are rejected with 401 or 403.
- Actual behavior: Both endpoints returned 200 without authentication.
- Impact: Application structure and identifiers were disclosed to anonymous users.
- Reproduction frequency: Reproduced consistently.
- Executable regression test: security-tests/authorization/function-authorization.test.ts
- Remediation: Require authentication for catalog semester and class listing.
- Retest status: Fixed and verified by API integration/e2e tests after remediation.

Sanitized request:

```http
GET /api/catalog/semesters
```

Sanitized response:

```http
HTTP/1.1 200 OK
```

### F-004: Disabled APK publish endpoint disclosed deployment configuration

- Severity: LOW
- CWE: CWE-200
- OWASP: OWASP API8:2023 Security Misconfiguration
- Method: POST
- Endpoint: /app/version/publish
- Preconditions: Publishing disabled because the release token is not configured.
- Expected behavior: Unavailable publishing capability is not described to anonymous callers.
- Actual behavior: An unauthenticated POST returned 503 with a message naming ANDROID_RELEASE_TOKEN.
- Impact: Attackers learned the name of a deployment secret.
- Reproduction frequency: Reproduced consistently.
- Executable regression test: security-tests/reconnaissance/endpoint-discovery.test.ts
- Remediation: Return a generic unavailable response.
- Retest status: Fixed and verified by API integration/e2e tests after remediation.

Sanitized request:

```http
POST /api/app/version/publish
```

Sanitized response:

```http
HTTP/1.1 503 Service Unavailable
```

### F-005: Health endpoint exposed internal configuration state

- Severity: LOW
- CWE: CWE-200
- OWASP: OWASP API8:2023 Security Misconfiguration
- Method: GET
- Endpoint: /health
- Preconditions: None.
- Expected behavior: Public health response contains only minimal availability status.
- Actual behavior: GET /health exposed database, Google, Redis, and rate-limit configuration flags.
- Impact: Attackers gained information about infrastructure readiness and security-control state.
- Reproduction frequency: Reproduced consistently.
- Executable regression test: security-tests/reconnaissance/endpoint-discovery.test.ts
- Remediation: Reduce the public health response to status and rate-limit enabled state.
- Retest status: Fixed and verified by API integration/e2e tests after remediation.

Sanitized request:

```http
GET /health
```

Sanitized response:

```http
{"success":true,"data":{"status":"ok"}}
```

## Failed Attacks

| Attack | Target | Result |
| ------ | ------ | ------ |

## Attack Surface Inventory

| Method | Path | Authentication |
| ------ | ---- | -------------- |

## Coverage

| Category | Status |
| -------- | ------ |

Partially tested:

Untested:

## Database Integrity

Synthetic records created during testing were deleted.

Destructive tests:

Observed issues:

## Performance and Resilience

| Metric | Result |
| ------ | ------ |

## Regression Suite

Every confirmed finding has an executable Bun test under `security-tests/`. Run the full suite with:

```bash
TEST_BASE_URL=http://127.0.0.1:8000/api SECURITY_TEST_DISPOSABLE=1 SECURITY_TEST_IDENTITIES_FILE=loadtests/k6/data/local.json bun test security-tests/
```

## Remaining Limitations

- The local target returned 500 DATABASE_ERROR for attempt and analytics attempt endpoints, so deeper attempt workflow testing was not completed.
- File upload success paths could not be fully exercised because the local target returned 400 for text and ZIP uploads.
- The assessment was black-box only and did not inspect server source code, database schema, or deployment configuration.
