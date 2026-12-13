# Task: Create a Production-Quality Bun Testing Skill with Blind Testing

Create a comprehensive Markdown skill file at:

`.agents/skills/bun-testing/SKILL.md`

## Objective

Build an AI-agent skill that teaches agents to write, review, improve, and maintain reliable unit tests for our existing Bun + TypeScript monorepo.

The skill must be based on the official Bun testing APIs and actual conventions, architecture, and dependencies found in our repository.

**Critical requirement: Blind Testing**

The skill must establish a strict blind-testing methodology in which the test-authoring agent never sees production implementation code.

The purpose is to discover genuine production defects through independently designed behavioral tests, rather than writing tests that simply confirm the implementation's existing assumptions or reproduce its existing mistakes.

---

## 1. Repository Inspection

Before writing the skill:

- Inspect root `package.json` and `bun.lock`.
- Inspect workspace configuration and package structure.
- Identify the existing testing framework and test scripts.
- Examine representative unit and integration tests.
- Inspect TypeScript and Biome configurations.
- Identify existing mocking, fixtures, factories, and test utilities.
- Understand our DDD architecture and module boundaries.
- Identify how Hono handlers, application services, domain logic, and repositories are tested.

Do not invent conventions or assume every package uses the same testing setup.

**Important separation:** Repository inspection is for understanding project conventions and documenting the skill. It must not weaken the blind-testing restrictions imposed on the test-authoring agent.

## 2. Blind Testing Architecture

Define two strictly separated roles.

### Role A: Test Authoring Agent

This agent:

- Must NEVER read production implementation files.
- Must NEVER inspect private implementation details.
- Must NEVER read production source to discover how a function works.
- Must NEVER inspect implementation-specific bug fixes or workarounds.
- Must NEVER derive expected results from existing implementation behavior.
- Must NEVER modify production code.
- Must write tests exclusively from independently established behavioral requirements.

It may receive:

- Explicit functional requirements.
- Approved behavioral specifications.
- Public API contracts.
- Input/output examples.
- Domain rules.
- Expected error contracts.
- Public interface documentation.
- Approved test environment instructions.

Access to public type definitions or API signatures must be explicitly controlled. These must not expose implementation logic.

### Role B: Test Execution / Evaluation Agent

This agent:

- Executes the tests produced by the blind author.
- Has permission to inspect test results.
- Can execute tests against the actual production implementation.
- Reports failures without exposing implementation source to the blind author.
- Identifies whether failures represent genuine behavioral defects, invalid assumptions, or test infrastructure problems.
- Can coordinate with a separate authorized production-fixing agent.

The two roles must not share production source access.

### Isolation Requirements

Design the workflow so the blind agent cannot accidentally access implementation code through:

- Repository-wide search.
- IDE indexing.
- Source maps.
- Stack traces containing source snippets.
- Debugger inspection.
- Git history and implementation diffs.
- Build artifacts containing embedded source.
- Unrestricted filesystem access.
- Other agents' implementation reports.

Use separate workspaces, restricted filesystem permissions, or an isolated environment where practical.

Do not rely on instructions alone when filesystem-level isolation is possible.

---

## 3. Independent Behavioral Test Design

The test-authoring agent must think like an independent external tester.

For each public behavior:

1. Understand the requirement.
2. Identify valid and invalid inputs.
3. Determine expected outputs independently.
4. Identify relevant business invariants.
5. Identify security and authorization expectations.
6. Design boundary and failure scenarios.
7. Write tests without knowing how the implementation achieves the behavior.

### Critical Rules

- Never assume existing implementation behavior is correct.
- Never copy existing implementation logic into tests.
- Never calculate expected results by calling production functions.
- Never make expected values dynamically depend on actual implementation output.
- Never weaken assertions to accommodate unexpected production behavior.
- Never mark a test as correct simply because it passes.
- Never assume an existing test represents the complete specification.

**The expected result must come from the behavioral contract, not the implementation.**

Example:

Suppose a requirement states that a user cannot access another user's private resource.

The blind agent must independently construct:

- An authenticated owner.
- An authenticated non-owner.
- The target resource.
- Expected authorization outcomes.

It must verify that the non-owner is denied access.

It must not inspect the authorization middleware or repository implementation to determine how ownership is checked.

---

## 4. Mutation-Resistant Testing

The skill must explain how to write tests capable of detecting realistic production defects.

Consider:

- Incorrect comparison operators.
- Incorrect boundary conditions.
- Missing authorization checks.
- Incorrect ownership checks.
- Incorrect filtering.
- Incorrect pagination.
- Incorrect sorting.
- Incorrect aggregation.
- Incorrect error handling.
- Missing validation.
- Incorrect null handling.
- Duplicate processing.
- Race conditions.
- Incorrect transaction behavior.
- Inconsistent state updates.
- Incorrect event publication.
- Resource leakage.
- Incorrect handling of dependency failures.

Tests must verify observable behavior and business invariants.

Do not create artificial tests merely to increase mutation scores.

Where a mutation-testing tool is available, document how to use it without requiring the blind author to inspect production source.

A surviving mutation should trigger investigation, not automatic changes to production behavior.

---

## 5. Bun Testing Standards

Use native `bun:test`.

Cover:

- `describe`, `test`, `it`.
- `expect` and supported matchers.
- `beforeAll`, `afterAll`, `beforeEach`, `afterEach`.
- `mock`, `mock.module`, `spyOn`.
- Mock cleanup and restoration.
- Async tests and rejected promises.
- Test timeouts.
- Randomized test execution.
- Test coverage.

Do not introduce Jest or Vitest dependencies.

Verify Bun API examples against official documentation:

https://bun.sh/docs/test

## 6. Unit Testing Principles

Enforce:

- Arrange–Act–Assert.
- One clear behavioral objective per test.
- Deterministic and isolated tests.
- Meaningful assertions.
- Explicit test names describing expected behavior.
- Independent tests without execution-order dependencies.
- No arbitrary sleeps.
- No unnecessary mocking.
- No testing private implementation details.
- No duplicate tests verifying the same behavior.

## 7. Architecture-Aware Testing

Define testing strategies for:

- Domain entities and value objects.
- Domain services.
- Application use cases.
- Application services.
- DTO validation and schemas.
- Repository implementations.
- Hono route handlers.
- Middleware.
- Authentication and authorization.
- Error handling.
- Event handling.
- Background jobs and asynchronous workflows.

Respect existing DDD boundaries.

Test domain behavior independently of infrastructure.

Mock external dependencies at appropriate architectural boundaries.

For blind testing, use approved contracts and externally observable behavior rather than implementation inspection.

## 8. TypeScript and Code Quality

Strictly enforce:

- No `any`.
- No non-null assertions.
- No unnecessary type casts.
- No duplicated production validation logic inside tests.
- Reuse existing shared DTOs, schemas, types, and fixtures where permitted.
- No duplicated UUID or validation definitions when a shared source of truth already exists.
- Follow existing Biome formatting and lint rules.
- Keep test functions small and focused.

Do not expose production implementation merely to make test authoring easier.

## 9. Mocking and Test Isolation

Define clear rules for:

- Mocking external services.
- Mocking repositories.
- Mocking network requests.
- Mocking clocks and dates.
- Mocking environment variables.
- Mocking filesystem operations.
- Restoring spies and mocks.
- Avoiding shared mutable test state.

Prefer dependency injection and existing project abstractions over excessive module mocking.

Never connect to production services during unit tests.

## 10. Test Case Requirements

For every relevant behavior, independently consider:

1. Normal successful execution.
2. Invalid input.
3. Missing input.
4. Boundary values.
5. Empty collections.
6. Duplicate values.
7. Unauthorized access.
8. Missing resources.
9. Dependency failures.
10. Unexpected errors.
11. Concurrent execution where applicable.

Only include cases relevant to actual requirements.

Do not generate meaningless tests just to increase test counts.

## 11. Regression Testing

When discovering a production bug:

1. Record the externally observable failure.
2. Preserve the independent behavioral requirement.
3. Create a regression test demonstrating the violation.
4. Verify that the test fails against the defective production version.
5. Report the failure without exposing implementation details to the blind author.
6. Allow a separate authorized agent to investigate and fix production code.
7. Execute the same regression test against the corrected implementation.
8. Run relevant existing tests to detect regressions.

Never claim a bug is fixed without executing the relevant tests.

Never weaken regression assertions to make a test pass.

Never allow the blind test author to change its expected behavior merely because production disagrees.

## 12. Test Organization

Follow existing repository naming and directory conventions.

Establish clear distinctions between:

- Unit tests.
- Integration tests.
- End-to-end tests.
- Blind behavioral tests.

Do not accidentally turn unit tests into integration tests by connecting to real databases, Redis, external APIs, or other infrastructure.

Keep test authorship and test execution permissions separate.

## 13. Coverage and Verification

Explain how to:

- Run individual test files.
- Run tests for a workspace package.
- Run the complete test suite.
- Generate coverage reports.
- Identify uncovered branches.
- Verify test reliability.
- Detect flaky tests.
- Execute randomized tests.
- Evaluate mutation-testing results where supported.

Coverage percentages must not replace meaningful assertions.

Use repository scripts where possible.

## 14. Agent Workflow

Whenever asked to write or improve blind tests, the agent must:

1. Receive the approved behavioral specification.
2. Confirm its permitted access boundaries.
3. Inspect only approved contracts and test utilities.
4. Identify missing behavioral coverage.
5. Design expected results independently.
6. Write focused tests.
7. Execute through the authorized test-execution environment.
8. Analyze pass/fail results without accessing production source.
9. Fix invalid tests without weakening valid requirements.
10. Report exact test results and discovered behavioral violations.

For a separate authorized testing workflow that explicitly permits implementation inspection, document it as a different mode. Never silently mix the two modes.

Never claim commands were executed when they were not.

Never modify unrelated production code just to make tests pass.

---

## 15. Documentation Requirements

The resulting `SKILL.md` must:

- Be clear, structured, and practical.
- Include correct Bun-specific code examples.
- Explain recommended and prohibited patterns.
- Include reusable testing templates.
- Include blind-testing workflow examples.
- Include role separation and isolation requirements.
- Explain how to report genuine behavioral defects.
- Avoid unnecessary theory and repetitive explanations.
- Link to official Bun documentation.
- Be concise enough for an AI agent to follow consistently.

## Final Constraints

- Create only `.agents/skills/bun-testing/SKILL.md` unless another change is explicitly necessary.
- Do not modify application code, package dependencies, existing tests, or project configuration.
- Do not fabricate repository conventions.
- Verify all Bun API examples against official documentation.
- Follow existing repository coding standards.
- Make blind testing a mandatory, clearly documented capability.
- Do not compromise blind testing by allowing the test-authoring agent to inspect production implementation code.

## Completion Report

At completion, report:

1. Created skill file.
2. Repository conventions inspected.
3. Bun APIs documented and verified.
4. Blind-testing isolation strategy.
5. Testing workflow documented.
6. Any limitations or assumptions.

**Success criterion:** The blind test-authoring agent should be able to discover genuine production bugs through independently designed behavioral tests without ever seeing the production implementation it is testing.
