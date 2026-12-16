import { writeFileSync } from 'node:fs';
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

const reportPath = join(import.meta.dir, 'findings.json');
const findings = JSON.parse(await Bun.file(reportPath).text()) as FindingsReport;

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

const attackSurfaceRows = findings.attackSurface
  .map((item) => `| ${item.method} | ${item.path} | ${item.auth} |`)
  .join('\n');

const categoryRows = Object.entries(findings.coverage.categories)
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
const performanceRows = Object.entries(findings.performanceAndResilience)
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
