import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

type SessionEntry = {
  id: string;
  role: 'admin' | 'student';
  email: string;
  cookie: string;
};

type DatasetFile = {
  meta?: Record<string, unknown>;
  sessions?: SessionEntry[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function checkIdentity(baseUrl: string, entry: SessionEntry) {
  const response = await fetch(`${baseUrl}/auth/me`, {
    headers: { cookie: entry.cookie },
  });

  return {
    id: entry.id,
    role: entry.role,
    status: response.status,
    valid: response.status === 200,
  };
}

async function main() {
  const identitiesPath =
    process.env.SECURITY_TEST_IDENTITIES_FILE ?? 'loadtests/k6/data/local.json';
  const baseUrl = process.env.TEST_BASE_URL ?? 'http://127.0.0.1:8000/api';
  const fullPath = identitiesPath.startsWith('/')
    ? identitiesPath
    : join(process.cwd(), identitiesPath);

  if (!existsSync(fullPath)) {
    console.error(`Identity file not found: ${fullPath}`);
    process.exit(1);
  }

  const raw = JSON.parse(readFileSync(fullPath, 'utf8')) as unknown;
  const data = isRecord(raw) ? (raw as DatasetFile) : {};
  const sessions = Array.isArray(data.sessions) ? data.sessions : [];

  const results = [];
  for (const session of sessions) {
    results.push(await checkIdentity(baseUrl, session));
  }

  const report = {
    checkedAt: new Date().toISOString(),
    identitiesFile: identitiesPath,
    baseUrl,
    total: results.length,
    valid: results.filter((item) => item.valid).length,
    invalid: results.filter((item) => !item.valid).length,
    results,
  };

  const outPath = join(process.cwd(), 'security-tests/reporting/identity-readiness.json');
  writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
  console.log(
    JSON.stringify({ total: report.total, valid: report.valid, invalid: report.invalid }),
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
