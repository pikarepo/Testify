import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

type Finding = {
  id: string;
  title: string;
  severity: string;
  cwe: string;
  owasp: string;
  method: string;
  endpoint: string;
  preconditions: string;
  expected: string;
  actual: string;
  sanitizedRequest: string;
  sanitizedResponse: string;
  impact: string;
  reproductionFrequency: string;
  testPath: string;
  remediation: string;
  retestStatus: string;
};

type FailedAttack = {
  attack: string;
  target: string;
  result: string;
};

type AttackSurfaceEntry = {
  method: string;
  path: string;
  auth: string;
};

type FindingsReport = {
  target: { baseUrl: string; healthUrl: string; environment: string; identities: string };
  testRun: {
    command: string;
    tests: number;
    passed: number;
    failed: number;
    failedTestsAreConfirmedFindings: boolean;
    typeCheck: string;
    lint: string;
    requestBudget: string;
  };
  findings: Finding[];
  failedAttacks: FailedAttack[];
  attackSurface: AttackSurfaceEntry[];
  coverage: {
    categories: Record<string, string>;
    partiallyTested: string[];
    untested: string[];
  };
  databaseIntegrity: {
    summary: string;
    destructiveTests: string[];
    observedIssues: string[];
  };
  performanceAndResilience: Record<string, string>;
  finalAssessment: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const reportPath = join(import.meta.dir, 'findings.json');
const findings = JSON.parse(await Bun.file(reportPath).text()) as FindingsReport;
const metricsPath = join(import.meta.dir, 'runtime-metrics.json');
const runtime = existsSync(metricsPath)
  ? (JSON.parse(readFileSync(metricsPath, 'utf8')) as Record<string, unknown>)
  : null;
const inventoryPath = join(import.meta.dir, 'endpoint-inventory.json');
const inventory = existsSync(inventoryPath)
  ? (JSON.parse(readFileSync(inventoryPath, 'utf8')) as Record<string, unknown>)
  : null;
const coveragePath = join(import.meta.dir, 'coverage-matrix.json');
const coverageMatrix = existsSync(coveragePath)
  ? (JSON.parse(readFileSync(coveragePath, 'utf8')) as Record<string, unknown>)
  : null;

const findingBlocks = findings.findings
  .map((finding) => {
    return [
      `### ${finding.id}: ${finding.title}`,
      '',
      `- Severity: ${finding.severity}`,
      `- CWE: ${finding.cwe}`,
      `- OWASP: ${finding.owasp}`,
      `- Method: ${finding.method}`,
      `- Endpoint: ${finding.endpoint}`,
      `- Preconditions: ${finding.preconditions}`,
      `- Expected behavior: ${finding.expected}`,
      `- Actual behavior: ${finding.actual}`,
      `- Impact: ${finding.impact}`,
      `- Reproduction frequency: ${finding.reproductionFrequency}`,
      `- Executable regression test: ${finding.testPath}`,
      `- Remediation: ${finding.remediation}`,
      `- Retest status: ${finding.retestStatus}`,
      '',
      'Sanitized request:',
      '```http',
      finding.sanitizedRequest,
      '```',
      '',
      'Sanitized response:',
      '```http',
      finding.sanitizedResponse,
      '```',
    ].join('\n');
  })
  .join('\n\n');

const failedAttackRows = findings.failedAttacks
  .map((item) => `| ${item.attack} | ${item.target} | ${item.result} |`)
  .join('\n');

const attackSurfaceSource =
  findings.attackSurface.length > 0
    ? findings.attackSurface
    : runtime &&
        Object.keys((runtime.endpoints as Record<string, unknown> | undefined) ?? {}).length
      ? Object.values((runtime.endpoints as Record<string, unknown>) ?? {}).map((item: unknown) => {
          const record = isRecord(item) ? item : {};
          return {
            method: String(record.method ?? ''),
            path: String(record.path ?? ''),
            auth: String(record.auth ?? ''),
          };
        })
      : inventory && Array.isArray(inventory.endpoints)
        ? inventory.endpoints.map((item: unknown) => {
            const record = isRecord(item) ? item : {};
            return {
              method: String(record.method ?? ''),
              path: String(record.path ?? ''),
              auth: 'observed',
            };
          })
        : [];
const attackSurfaceRows = attackSurfaceSource
  .map((item: unknown) => {
    const record = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
    return `| ${record.method} | ${record.path} | ${record.auth} |`;
  })
  .join('\n');

const matrixCategories = isRecord(coverageMatrix?.categories)
  ? (coverageMatrix.categories as Record<string, unknown>)
  : {};
const categorySource =
  Object.keys(findings.coverage.categories).length > 0
    ? findings.coverage.categories
    : Object.keys(matrixCategories).length > 0
      ? Object.fromEntries(
          Object.entries(matrixCategories).map(([key, value]) => [key, String(value)]),
        )
      : runtime
        ? {
            'Total tests': String((runtime.testResults as unknown[] | undefined)?.length ?? 0),
            Passed: String(
              ((runtime.testResults as unknown[] | undefined) ?? []).filter(
                (t: unknown) => isRecord(t) && t.outcome === 'PASS',
              ).length,
            ),
            Blocked: String(
              ((runtime.testResults as unknown[] | undefined) ?? []).filter(
                (t: unknown) => isRecord(t) && t.outcome === 'BLOCKED',
              ).length,
            ),
            Failed: String(
              ((runtime.testResults as unknown[] | undefined) ?? []).filter(
                (t: unknown) => isRecord(t) && t.outcome === 'FAIL',
              ).length,
            ),
          }
        : {};
const categoryRows = Object.entries(categorySource)
  .map(([name, status]) => `| ${name} | ${status} |`)
  .join('\n');

const partiallyTested = findings.coverage.partiallyTested.map((item) => `- ${item}`).join('\n');
const untested = findings.coverage.untested.map((item) => `- ${item}`).join('\n');
const destructiveTests = findings.databaseIntegrity.destructiveTests
  .map((item) => `- ${item}`)
  .join('\n');
const observedIssues = findings.databaseIntegrity.observedIssues
  .map((item) => `- ${item}`)
  .join('\n');
const performanceSource =
  Object.keys(findings.performanceAndResilience).length > 0
    ? findings.performanceAndResilience
    : runtime
      ? {
          'HTTP requests': String(runtime.httpRequests ?? 0),
          Retries: String(runtime.retries ?? 0),
          'Failed connections': String(runtime.failedConnections ?? 0),
          'Throttled requests': String(runtime.throttledRequests ?? 0),
          'Max requests': String(runtime.requestBudget ?? 0),
          Concurrency: String(runtime.concurrency ?? 0),
        }
      : {};
const performanceRows = Object.entries(performanceSource)
  .map(([name, value]) => `| ${name} | ${value} |`)
  .join('\n');

const markdown = [
  '# Black-Box API Security Assessment',
  '',
  `Target: ${findings.target.baseUrl}`,
  `Health endpoint: ${findings.target.healthUrl}`,
  `Environment: ${findings.target.environment}`,
  '',
  findings.target.identities,
  '',
  '## Test Run',
  '',
  `- Command: \`${findings.testRun.command}\``,
  `- Tests: ${findings.testRun.tests}`,
  `- Passed: ${findings.testRun.passed}`,
  `- Failed: ${findings.testRun.failed}`,
  `- Failed tests represent confirmed findings: ${findings.testRun.failedTestsAreConfirmedFindings}`,
  `- Type check: ${findings.testRun.typeCheck}`,
  `- Lint: ${findings.testRun.lint}`,
  `- Request budget: ${findings.testRun.requestBudget}`,
  '',
  '## Executive Summary',
  '',
  findings.finalAssessment,
  '',
  '## Confirmed Findings',
  '',
  findingBlocks,
  '',
  '## Failed Attacks',
  '',
  '| Attack | Target | Result |',
  '| --- | --- | --- |',
  failedAttackRows,
  '',
  '## Attack Surface Inventory',
  '',
  '| Method | Path | Authentication |',
  '| --- | --- | --- |',
  attackSurfaceRows,
  '',
  '## Coverage',
  '',
  '| Category | Status |',
  '| --- | --- |',
  categoryRows,
  '',
  'Partially tested:',
  partiallyTested,
  '',
  'Untested:',
  untested,
  '',
  '## Database Integrity',
  '',
  findings.databaseIntegrity.summary,
  '',
  'Destructive tests:',
  destructiveTests,
  '',
  'Observed issues:',
  observedIssues,
  '',
  '## Performance and Resilience',
  '',
  '| Metric | Result |',
  '| --- | --- |',
  performanceRows,
  '',
  '## Regression Suite',
  '',
  'Every confirmed finding has an executable Bun test under `security-tests/`. Run the full suite with:',
  '',
  '```bash',
  findings.testRun.command,
  '```',
  '',
  '## Remaining Limitations',
  '',
  '- The local target returned 500 DATABASE_ERROR for attempt and analytics attempt endpoints, so deeper attempt workflow testing was not completed.',
  '- File upload success paths could not be fully exercised because the local target returned 400 for text and ZIP uploads.',
  '- The assessment was black-box only and did not inspect server source code, database schema, or deployment configuration.',
  '',
].join('\n');

writeFileSync(join(import.meta.dir, 'security-report.md'), `${markdown}\n`);
console.log(`Wrote ${join(import.meta.dir, 'security-report.md')}`);
