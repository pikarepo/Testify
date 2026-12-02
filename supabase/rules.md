AI Instructions: Safe Database Migration Architecture
Objective
Redesign the existing database migration system so migrations execute
safely and predictably across development and production environments.

The project has multiple AI agents working on the development server.
Development agents may create, edit, test, and apply migrations against
the development database. Production also runs migrations automatically
after deployment.

The current risk is that an old migration file may be edited, reused, or
executed again. This can cause duplicate-column errors, missing-table
errors, data corruption, conflicting schema changes, or deployment
failures.

Build a robust migration workflow that prevents these problems.

Do not assume a specific ORM, database, framework, or migration library.
First inspect the existing project and identify its database, migration
tool, deployment process, and current migration history. Adapt the
implementation to the actual stack instead of introducing an unnecessary
new system.
1. Core migration rules
Rule 1: Applied migrations are immutable
- A migration that has been successfully applied to an environment
  must never be executed again in that environment.
- Never silently rerun an applied migration because its file was
  edited.
- Never overwrite an existing migration to introduce a new schema
  change.
- If an applied migration needs correction, create a new migration
  that safely moves the database from its current state to the desired
  state.
- Do not automatically modify production migration history to make a
  migration appear unapplied.
Rule 2: Every migration must have a unique identity
- Every migration must have a globally unique, stable ID.
- Prefer timestamp-based IDs with sufficient precision or another
  collision-resistant naming strategy.
- Never reuse a migration ID, even if the original migration file was
  deleted.
- Migration filenames and IDs must remain stable after creation.
- Multiple agents must not generate conflicting migration identities.
Example:
migrations/
  20261202090000_create_users.ts
  20261202091500_add_user_status.ts
  20261202093000_create_orders.ts
  20261202100000_add_order_reference.ts
These are examples only. Follow the project's existing naming and
language conventions.
Rule 3: Maintain a migration history table
Create or use a dedicated migration tracking table.

It should store at least:
- Migration ID.
- Migration filename.
- Content checksum (such as SHA-256).
- Execution status.
- Execution start time.
- Successful completion time.
- Execution duration, if practical.
- Error details for failed attempts, where appropriate.
The migration history table is the authoritative record of what has been
applied to each database.

Do not determine whether a migration has run merely by checking whether
a table or column exists.
Rule 4: Use checksums to detect modified migrations
Before executing migrations:
1. Read the migration files.
2. Calculate their checksums.
3. Compare them with the recorded checksums for previously applied
   migrations.
4. If an applied migration's checksum has changed, stop execution and
   report an error.
5. Do not automatically execute the changed file.
6. Tell the developer to create a new migration containing the
   correction.
Example error:
MIGRATION INTEGRITY ERROR

Migration: 20261202090000_create_users
Status: Already applied
Problem: File contents have changed.

This migration cannot be executed again.
Create a new migration to apply the required changes.
An applied migration with a modified checksum must never be silently
accepted.
2. Environment separation
Development and production must maintain independent migration
histories.

For example:
Development Database
  |
  +-- Migration history: development database
  +-- Development migration executions

Production Database
  |
  +-- Migration history: production database
  +-- Production migration executions
Rules:
- Never use development migration history to decide what production
  should execute.
- Never use production migration history to decide what development
  should execute.
- Each database determines its own pending migrations using its own
  migration history.
- Environment configuration must select the correct database
  explicitly.
- Never allow a development agent to accidentally connect to the
  production database.
- Production credentials must not be available to ordinary development
  agents unless explicitly required and securely authorized.
A migration may be pending in production even if it has already run in
development. That is expected.

A migration must execute once in each environment, not once globally.
3. Migration execution algorithm
Implement a central migration runner.

It must follow this sequence:
1. Load and validate the target database configuration.
2. Identify the environment and database.
3. Acquire a database-level migration lock.
4. Initialize the migration history table if necessary.
5. Discover migration files.
6. Validate migration IDs and detect duplicates.
7. Calculate migration checksums.
8. Compare applied migrations against recorded checksums.
9. Stop if an already-applied migration has been modified.
10. Identify migrations that have not been applied to this database.
11. Execute only pending migrations, in deterministic ID order.
12. Record successful execution and checksum.
13. Release the migration lock.
14. Report the final result.
Important:
- Never execute a migration that is already recorded as successfully
  applied.
- Never skip a failed migration and continue with dependent
  migrations.
- Never treat an incomplete migration as successful.
- Never silently ignore migration errors.
- If there are no pending migrations, exit successfully with a clear
  message.
- Running the migration command multiple times must be safe and
  produce no duplicate changes.
4. Concurrency protection for multiple AI agents
Multiple development agents may attempt to run migrations
simultaneously.

Prevent this using a database-level lock, advisory lock, or another
reliable locking mechanism supported by the database.

Requirements:
- Only one migration runner may execute migrations against a database
  at a time.
- A second runner must wait or exit with a clear message.
- The lock must be released after success or failure.
- Handle process termination and stale locks safely using the
  database's supported locking mechanism.
- Do not rely only on an in-memory JavaScript or application-level
  boolean lock.
The lock must protect the actual target database, not just one
application process.
5. Transaction and failure handling
Use transactions for migrations when supported by the database and when
the migration operations are transaction-compatible.

For each migration:
1. Begin a transaction when supported.
2. Execute the migration.
3. Record it as successfully applied only after the migration succeeds.
4. Commit the transaction.
5. On failure, roll back when possible.
6. Record useful failure information without marking the migration as
   successfully applied.
Some database operations cannot run inside transactions. Handle these
explicitly according to the database's capabilities.

Do not claim that a migration is atomic when the database or operation
cannot guarantee atomicity.

For non-transactional operations:
- Make the migration as restart-safe as practical.
- Detect and report partial execution.
- Provide a deliberate recovery procedure.
- Do not blindly rerun partially completed operations.
- Require a developer to inspect and resolve ambiguous partial states
  when automatic recovery is unsafe.
6. Development workflow
Development agents should be able to:
- Generate new migrations.
- Apply pending migrations to the development database.
- Test migrations.
- Inspect migration history.
- Detect migration conflicts.
- Verify that the development database matches the migration
  definitions.
However:
- Agents must not edit migrations that have already been applied.
- Agents must not reuse an old migration ID.
- Agents must not delete applied migration files.
- Agents must create a new migration for every correction.
- Agents must not use production migration commands during
  development.
If an existing development migration has already been applied and needs
correction, generate a new forward migration.

If the development database needs a complete reset, provide a separate
explicit development-only reset command. It must refuse to run against
production.

Never automatically reset a database as part of normal migration
execution.
7. Production deployment workflow
Production migrations must run automatically after deployment through
one controlled migration command.

Expected deployment sequence:
Build application
      |
      v
Deploy application
      |
      v
Run migration command
      |
      v
Validate database and migration history
      |
      v
Start or enable application
      |
      v
Deployment complete
Requirements:
- Production executes only migrations pending in its own migration
  history.
- Applied migrations are skipped.
- Modified applied migrations cause deployment to stop with an
  integrity error.
- Migration failures must fail the deployment.
- Do not start or enable the new application version if its required
  migrations failed.
- Use the database-level lock to prevent multiple deployment instances
  from migrating simultaneously.
- Do not run migrations independently from every application worker or
  server instance.
- Prefer a single deployment migration job or a single controlled
  migration process.
- Never automatically roll back production schema changes just because
  deployment failed.
- Provide a documented recovery strategy.
Important: Backward-compatible migrations
Where practical, use an expand-and-contract approach:
1. Add new columns, tables, or structures without immediately removing
   old ones.
2. Deploy application code that supports both old and new structures.
3. Migrate or backfill data safely.
4. Switch application usage to the new structure.
5. Remove obsolete structures in a later deployment after verifying
   they are no longer needed.
This reduces downtime and prevents old application instances from
breaking during rolling deployments.
8. Migration commands
Inspect the existing package scripts and implement equivalent commands
using the project's conventions.

The system should support operations such as:
migration:create
migration:status
migration:validate
migration:up
migration:history
migration:reset:dev
These are conceptual command names. Adapt them to the existing stack.

Expected behavior:

  Command     Behavior
  Create      Generate a new uniquely identified migration
Status      Show applied, pending, and failed migrations
Validate    Check IDs, checksums, and migration consistency
Up          Apply only pending migrations
History     Display recorded execution history
Reset dev   Explicitly reset development database only

The production deployment should use the normal up operation, not a
reset or force operation.

Avoid adding commands that silently bypass migration history or checksum
validation.
9. Existing migration history and adoption
Do not assume the existing database is empty.

Before implementing the new system:
1. Inspect existing migration files.
2. Inspect the current migration tracking mechanism.
3. Inspect development and production database migration histories if
   safely accessible.
4. Identify migrations that have already been applied.
5. Identify modified, duplicated, missing, or conflicting migration
   files.
6. Determine whether the existing migration system can be upgraded
   without losing history.
Create a safe adoption plan.

Do not automatically mark every existing migration as applied without
verifying the actual database state.

Do not automatically execute the entire old migration directory against
an existing production database.

If the current migration history is incomplete or inconsistent, stop and
report the exact issue. Propose a controlled baseline or reconciliation
procedure that preserves the existing database.

Do not modify production data or schema just to make the new migration
system appear consistent.
10. Required safety checks
The implementation must include checks for:
- Duplicate migration IDs.
- Missing migration files for previously applied migrations.
- Modified applied migration checksums.
- Failed or incomplete migrations.
- Concurrent migration execution.
- Wrong environment configuration.
- Accidental production reset.
- Migration dependency/order problems.
- Empty migration files.
- Migration execution failures.
- Database connection failures.
- Partially completed non-transactional migrations.
Never silently continue when database state is ambiguous.
11. Testing requirements
Write automated tests for at least these scenarios:
Test A: First execution
A new migration is applied and recorded successfully.
Test B: Second execution
The same migration runner is executed again. The migration is skipped
because it is already applied.
Test C: Modified old migration
An applied migration file is changed. Validation detects its checksum
mismatch and stops execution.
Test D: New correction migration
A new migration is created to correct the old migration's result. Only
the new migration executes.
Test E: Different environments
A migration applied in development remains pending in production until
production executes it.
Test F: Concurrent agents
Two migration runners start simultaneously. Only one can execute
migrations at a time.
Test G: Migration failure
A failed migration is not marked as successfully applied, and dependent
migrations do not execute.
Test H: Production safety
A development-only reset command refuses to run against production.
Test I: No pending migrations
The migration command exits successfully without changing the database.
Test J: Missing migration file
If an applied migration is missing from the repository, validation
reports the problem instead of silently ignoring it.
12. Implementation instructions for the AI agent
Work directly with the existing project's architecture.

Before changing anything:
- Inspect the current database configuration.
- Inspect the migration system.
- Inspect deployment scripts and lifecycle hooks.
- Identify how development agents currently execute migrations.
- Identify how production deployment currently executes migrations.
- Identify the database's transaction and locking capabilities.
Then:
1. Explain the current migration failure risk.
2. Propose a migration architecture compatible with the existing
   project.
3. Implement the migration runner and tracking mechanism.
4. Implement environment separation and database locking.
5. Implement checksum validation.
6. Integrate migration execution into the existing deployment process.
7. Add tests for the required scenarios.
8. Update developer documentation.
9. Verify that existing database migration history is preserved.
Do not replace the entire database or migration framework unnecessarily.

Do not make assumptions about production database state.

Do not perform destructive production operations.

Do not bypass existing migration history to make tests pass.

If an operation could modify or destroy production data, stop and
request explicit authorization.
Final acceptance criteria
The system is complete only when all of the following are true:
- Development agents can safely create and apply new migrations.
- Multiple agents cannot execute migrations concurrently against the
  same database.
- Development and production maintain independent migration histories.
- Production automatically applies pending migrations after
  deployment.
- Previously applied migrations never execute again.
- Editing an applied migration is detected through checksum
  validation.
- Corrections are delivered through new migration files.
- Failed migrations do not get falsely recorded as successful.
- Repeated deployment does not rerun completed migrations.
- A migration already applied in development can correctly run once in
  production.
- Production cannot accidentally be reset by development commands.
- Existing migration history and database data remain preserved.