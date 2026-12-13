/**
 * Thin compatibility shim.
 *
 * The TSV -> JSON builder now lives on the agent side
 * (`apps/agent-server/builder/build-catalog-bank.ts`) so agents build the JSON
 * they submit. This script keeps the historical standalone workflow
 * (`bun scripts/build-catalog-bank.ts`, `bun run catalog:build`) working with
 * the same env vars, output path and console summary.
 *
 * The Main Server never trusts this output: `agent-bridge` re-verifies every
 * payload before it reaches the catalog.
 */
import { runCliMain } from '../apps/agent-server/builder/build-catalog-bank';

process.exit(runCliMain({ baseDir: import.meta.dir }));
