# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Medplum is a full-stack TypeScript monorepo for building healthcare applications. It implements a FHIR R4-compliant Clinical Data Repository (CDR) with an Express API server, React component library, and SDK client. The stack uses PostgreSQL for storage, Redis for caching/jobs, and BullMQ for background workers.

## Running Medplum (Docker Full-Stack)

The primary way to run the entire Medplum stack is via Docker. No local Node.js installation is required for running — only Docker.

### Start the stack

```bash
docker compose -f docker-compose.full-stack.yml up -d
```

This starts 4 containers in dependency order (Postgres -> Redis -> Server -> App):

| Service          | Image                          | Port  | URL                              |
|------------------|--------------------------------|-------|----------------------------------|
| PostgreSQL 16    | `postgres:16`                  | 5432  | `localhost:5432`                 |
| Redis 7          | `redis:7`                      | 6379  | `localhost:6379`                 |
| Medplum Server   | `medplum/medplum-server:latest`| 8103  | `http://localhost:8103`          |
| Medplum App (UI) | `medplum/medplum-app:latest`   | 3000  | `http://localhost:3000`          |

### Verify the stack is healthy

```bash
# All containers should show "healthy"
docker compose -f docker-compose.full-stack.yml ps

# Server healthcheck (should return {"ok":true,...})
curl -s http://localhost:8103/healthcheck

# App should return HTTP 200
curl -s -o /dev/null -w "%{http_code}" http://localhost:3000
```

### Default credentials

| Field              | Value                |
|--------------------|----------------------|
| App admin email    | `admin@example.com`  |
| App admin password | `medplum_admin`      |
| Database user      | `medplum`            |
| Database password  | `medplum`            |
| Redis password     | `medplum`            |

### Stop the stack

```bash
# Stop and remove containers (keeps database volume for next start)
docker compose -f docker-compose.full-stack.yml down

# Stop and DESTROY all data (fresh start next time)
docker compose -f docker-compose.full-stack.yml down -v
```

### Restart a single service

```bash
docker compose -f docker-compose.full-stack.yml restart medplum-server
```

### View logs

```bash
# All services
docker compose -f docker-compose.full-stack.yml logs -f

# Single service
docker compose -f docker-compose.full-stack.yml logs -f medplum-server
```

### Key environment variables (server)

The server is configured entirely via environment variables in `docker-compose.full-stack.yml`.
The most important ones:

- `MEDPLUM_PORT` — Server listen port (8103)
- `MEDPLUM_BASE_URL` — Server base URL (`http://localhost:8103/`)
- `MEDPLUM_APP_BASE_URL` — App URL (`http://localhost:3000/`)
- `MEDPLUM_DATABASE_*` — Postgres connection (HOST, PORT, DBNAME, USERNAME, PASSWORD)
- `MEDPLUM_REDIS_*` — Redis connection (HOST, PORT, PASSWORD)
- `MEDPLUM_VM_CONTEXT_BOTS_ENABLED` — Enable in-process bot execution (true)

### Alternative: Infrastructure-only Docker (for local Node.js development)

If you need to develop against local source code (requires Node.js ^22.18.0 || >=24.2.0):

```bash
docker compose up -d                  # Start only Postgres 16 + Redis 7
```

Then run the server and app locally (see Build & Development Commands below).

## Build & Development Commands

These commands require Node.js ^22.18.0 || >=24.2.0 installed locally. Only needed if you are developing/modifying Medplum source code — not needed for just running it.

```bash
# Install and build
npm install
npm run build                         # Build all packages (excluding docs/examples) via Turbo
npm run build:fast                    # Build only @medplum/app + @medplum/server and deps

# Lint and format
npm run lint                          # ESLint across all packages
npm run lint:fix                      # ESLint auto-fix
npm run prettier                      # Prettier format all TS/JS/JSON

# Test (all packages via Turbo)
npm run test

# Test a single package
cd packages/core && npx jest
cd packages/server && npx jest

# Test a single file
cd packages/core && npx jest src/client.test.ts

# Test a single test by name
cd packages/core && npx jest --testNamePattern="test name pattern"

# Server development (requires `docker compose up -d` for Postgres/Redis)
cd packages/server
npm run dev                           # tsx watch with OpenTelemetry instrumentation
npm run migrate                       # Run database migrations

# App development
cd packages/app
npm run dev                           # Vite dev server on port 3000

# Code generation (regenerates fhirtypes, JSON schemas, mock data)
cd packages/generator && npm run generate
```

## Architecture

### Package Dependency Hierarchy

```
Tier 0 (no Medplum deps):  fhirtypes (pure .d.ts types), definitions (FHIR JSON bundles)
Tier 1 (foundation):       core (FHIR client, utilities, schema, FHIRPath, crypto)
Tier 2 (routing):          fhir-router (DB-agnostic FHIR REST/GraphQL routing)
Tier 3 (server):           server (Express + PostgreSQL + Redis + BullMQ)
Tier 3 (UI):               react-hooks -> react (Mantine-based components) -> app (Vite SPA)
Utilities:                 mock, ccda, hl7, cli, agent, cdk, generator
```

All internal packages use the `@medplum/*` namespace. Build order is managed by Turbo with `dependsOn: ["^build"]`.

### Server Structure (packages/server/src/)

- **app.ts** - Express app with middleware stack
- **fhir/routes.ts** - Main FHIR REST API, delegates to FhirRouter
- **fhir/repo.ts** - PostgreSQL-backed FhirRepository implementation
- **fhir/operations/** - 60+ custom FHIR operation handlers (modular, one file per operation)
- **auth/** - OAuth 2.0, OpenID Connect, SMART-on-FHIR
- **workers/** - BullMQ background job processors
- **migrations/** - Database migration system

### FhirRouter Pattern (packages/fhir-router/)

The FhirRouter is storage-agnostic. It accepts a `FhirRepository` interface and routes FHIR REST operations. The server provides a PostgreSQL implementation; `@medplum/mock` provides an in-memory one for tests.

### Code Generation Pipeline

`packages/generator` reads FHIR StructureDefinitions from `packages/definitions` and generates:
- TypeScript type definitions -> `packages/fhirtypes/src/` (214 .d.ts files)
- JSON Schema -> `packages/definitions`
- Base schema for validation
- Mock client data fixtures

### React Components (packages/react/)

Components are organized by FHIR data type (e.g., `AddressInput/`, `HumanNameDisplay/`, `ReferenceInput/`). Higher-level components include `ResourceForm`, `ResourceTable`, `SearchControl`, `QuestionnaireForm`, and `PatientSummary`. Built on Mantine UI library.

## Testing

- **Framework**: Jest 30 with babel-jest transformer
- **Environments**: `jsdom` for frontend packages (core, react, app), `node` for server
- **Test location**: Co-located with source as `*.test.ts` files in `src/`
- **Server specifics**: Custom test sequencer runs `seed.test.ts` first; 30s timeout
- **React/App**: 120s timeout
- **HTTP testing**: supertest / superwstest for server tests
- **AWS mocking**: aws-sdk-client-mock for server AWS service tests
- **FHIR mock**: `@medplum/mock` provides an in-memory FHIR repository

## Code Standards

- **TypeScript**: Strict mode, `noUnusedLocals`, `noImplicitReturns`, target esnext, bundler module resolution
- **Dual output**: Packages emit both ESM (.mjs) and CJS (.cjs) via esbuild
- **Prettier**: 120 char width, single quotes, es5 trailing commas, organize-imports plugin
- **ESLint**: Shared config from `@medplum/eslint-config` (flat config)
- **Biome**: Linter enabled with max cognitive complexity of 15, `useBlockStatements` enforced
- **License headers**: All source files start with Apache-2.0 SPDX header

## FHIR Domain Notes

- FHIR resources are strongly typed via `@medplum/fhirtypes` (e.g., `Patient`, `Observation`, `Bundle`)
- `identifier` is always an array, never a single value
- Date/time fields are ISO 8601 strings, not JS Date objects
- `Reference` fields use the format `{ reference: "ResourceType/id" }`
- OperationOutcome is the standard error response format
- Use `MedplumClient` from `@medplum/core` for API interactions, not raw fetch

## Harness Validation Gates

The `.harness/validate.sh` script runs quality gates in Docker. It uses the existing
full-stack Docker Compose (starting it if needed) and runs a `node:22` container on the
same network. No local Node.js required.

```bash
.harness/validate.sh                  # Run all gates
```

What happens when you run it:
1. Ensures the full-stack is running (`docker compose -f docker-compose.full-stack.yml up -d`)
2. Seeds the `medplum_test` database if it doesn't exist
3. Spins up a `node:22` container on the `medplum_default` network
4. Runs `npm install`, then each gate in order (fail-fast)
5. Node modules are cached in a Docker volume (`medplum-validate-node-modules`) between runs

| Gate       | Command                        | Notes                                    |
|------------|--------------------------------|------------------------------------------|
| lint       | `npm run lint`                 | ESLint across all packages               |
| format     | `npm run prettier -- --check`  | Prettier check (no writes)               |
| typecheck  | SKIP                           | Covered by the build gate (tsc in build) |
| build      | `npm run build`                | Full Turbo build of all packages         |
| test       | `npm run test`                 | Jest tests across all packages via Turbo |
| security   | SKIP                           | No scanner configured yet                |

Gate results are written to `.harness/gate-output/<gate>.txt`. Exit code 0 = all passed.

## AI Harness Configuration

> The following sections were added by the AI engineering harness.
> They provide additional context for the harness's specialized agents.

### Common Pitfalls (things AI agents get wrong)

<!-- Add to this list over time as you observe patterns in agent failures. -->
<!-- The setup agent will populate initial entries based on codebase exploration. -->

### 3-Tier Error Model

This project uses a standard 3-tier error categorization for data processing:
- **Clean**: Record passes all validation, imports successfully. Silent normalizations are clean.
- **Warned**: Record has non-critical issues, imports with warnings logged.
- **Rejected**: Record has critical issues, cannot import, error logged with original data.

Import summaries follow this JSON format:
```json
{
  "summary": { "total": 0, "clean": 0, "warned": 0, "rejected": 0 },
  "warned": [{ "record_id": "...", "reasons": ["..."], "original_data": {} }],
  "rejected": [{ "record_id": "...", "reasons": ["..."], "original_data": {} }]
}
```

### What NOT to Do

- Do not modify files outside the scope of your ticket
- Do not add dependencies without explicit need from the ticket
- Do not "improve" or refactor surrounding code
- Do not write placeholder implementations -- implement fully or escalate
- **NEVER run `npm install` directly on the host machine** -- always use Docker for all Node.js operations (install, build, test, lint). Use the full-stack Docker Compose or a `node:22` container on the `medplum_default` network.


<!-- BEGIN BEADS INTEGRATION v:1 profile:minimal hash:ca08a54f -->
## Beads Issue Tracker

This project uses **bd (beads)** for issue tracking. Run `bd prime` to see full workflow context and commands.

### Quick Reference

```bash
bd ready              # Find available work
bd show <id>          # View issue details
bd update <id> --claim  # Claim work
bd close <id>         # Complete work
```

### Rules

- Use `bd` for ALL task tracking — do NOT use TodoWrite, TaskCreate, or markdown TODO lists
- Run `bd prime` for detailed command reference and session close protocol
- Use `bd remember` for persistent knowledge — do NOT use MEMORY.md files

## Session Completion

**When ending a work session**, you MUST complete ALL steps below. Work is NOT complete until `git push` succeeds.

**MANDATORY WORKFLOW:**

1. **File issues for remaining work** - Create issues for anything that needs follow-up
2. **Run quality gates** (if code changed) - Tests, linters, builds
3. **Update issue status** - Close finished work, update in-progress items
4. **PUSH TO REMOTE** - This is MANDATORY:
   ```bash
   git pull --rebase
   bd dolt push
   git push
   git status  # MUST show "up to date with origin"
   ```
5. **Clean up** - Clear stashes, prune remote branches
6. **Verify** - All changes committed AND pushed
7. **Hand off** - Provide context for next session

**CRITICAL RULES:**
- Work is NOT complete until `git push` succeeds
- NEVER stop before pushing - that leaves work stranded locally
- NEVER say "ready to push when you are" - YOU must push
- If push fails, resolve and retry until it succeeds
<!-- END BEADS INTEGRATION -->
