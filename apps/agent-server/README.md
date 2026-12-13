# Agent Server

Separate Bun/TypeScript service that generates study content and questions for
the Main Server. It is **not** part of `apps/api`: it runs as its own OS user,
process, directory, environment file and workspace root, and it never connects
to the Main database.

## Trust boundary

| Trusted (supervisor)                               | Untrusted (workers / agent output) |
| -------------------------------------------------- | ---------------------------------- |
| WebSocket to the Main Server, shared machine token | Everything inside a job workspace  |
| Provider API keys                                  | TSV/JSON produced by the model     |
| Workspace root, path validation                    | Provider responses                 |
| The moved TSV -> JSON builder                      | —                                  |

Only `packages/agent-protocol` is shared with the Main Server. The Main Server
re-verifies every payload (`apps/api/modules/agent-bridge/infrastructure/verifier.ts`)
before anything reaches the catalog — this service's own schema check is an
early warning, never authority.

## Worker sandbox

Every attempt runs in its own process, never in the supervisor:

| Backend       | Isolation                                                                                                                                                                                       | When                                           |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| `bwrap`       | user namespaces, read-only `/`, writable workspace only, private `/tmp`, no network, `cap-drop ALL`                                                                                             | default when `bwrap` is installed              |
| `systemd-run` | transient unit: `ProtectSystem=strict`, `ProtectHome`, `ReadWritePaths=<workspace>`, `MemoryMax`, `CPUQuota`, `TasksMax`, `RestrictAddressFamilies=AF_UNIX`, `SystemCallFilter=@system-service` | opt-in via `AGENT_SANDBOX_BACKEND=systemd-run` |
| `direct`      | **none** (timeout + output caps only)                                                                                                                                                           | dev fallback, logs a warning                   |

Backends are never silently downgraded: an unknown value fails startup, and
`direct` warns loudly. Every backend also enforces a wall-clock timeout, kills
the whole process group on timeout/cancel, and caps captured output.

Workers get no provider keys and no database credentials. They write TSV/JSON
into their own workspace and request model completions over a per-job Unix
socket with a random 48-hex-char token, which the supervisor verifies before
injecting the API key. A worker that guesses another job's socket path is still
denied by the token.

Landlock/AppArmor are host-level additions on top of this: the code applies
namespace-based filesystem confinement, not a Landlock ruleset.

## Job flow

1. Main sends `job.assign` with the pinned chapter/topic structure.
2. The supervisor writes the job into the workspace and spawns a sandboxed
   worker. The worker asks for a completion over IPC; the supervisor resolves
   the provider (holding the key) and returns **TSV** (questions) or **JSON
   items** (study content).
3. The builder (`builder/build-catalog-bank.ts`) converts TSV to the
   `CatalogImportDTO` shape and validates it locally (trusted side).
4. The payload is sent as `result.meta` + `result.chunk[]` + `result.end`, with
   a SHA-256 of the exact JSON text.
5. Main verifies and answers with `verification.verdict`.
   `rejected` issues are fed back into the next attempt (up to `maxAttempts`);
   `accepted` frees the workspace and the job slot.

Jobs are bounded by `AGENT_MAX_CONCURRENT_JOBS`; the Main Server queues the rest.

## Running

```bash
cp apps/agent-server/.env.example apps/agent-server/.env
# edit the token and provider keys, chmod 0600
bun run agent:dev            # development
bun run agent:start          # production
bun run --cwd apps/agent-server typecheck
bun test apps/agent-server
```

The builder keeps its historical standalone CLI as well:

```bash
bun run catalog:build        # scripts/build-catalog-bank.ts -> shim -> this builder
```

## Deployment notes (VPS)

- `/opt/agent-server` owned by user `agentserver`; separate systemd unit.
- Binds `127.0.0.1` only. The Main Server dials out; no inbound public port.
- Workspaces under `/var/lib/agent-server/workspaces/<agent>/<job>/`; jobs are
  deleted after completion.
- Provider keys live only in this service's env file (`0600`), never in the
  Main Server and never handed to a worker.
- Workers get their isolation from `bwrap`/`systemd-run` per job (see above).
  Additionally harden the service unit itself: `NoNewPrivileges`, `PrivateTmp`,
  `ProtectSystem=strict`, `ProtectHome=read-only`, `MemoryMax`, and
  `ReadWritePaths` limited to the workspace root.
- Installing `bubblewrap` and confirming `systemctl show <unit> -p NoNewPrivileges`
  is part of the deployment checklist; the startup log prints the active
  backend so a downgrade to `direct` is visible.
