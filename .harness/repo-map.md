# Medplum Monorepo Map

## Repository Overview

**Medplum** is a full-stack TypeScript monorepo implementing a FHIR R4-compliant Clinical Data Repository (CDR) with:
- Express.js API server (packages/server)
- React component library & web UI (packages/app, packages/react)
- TypeScript SDK client (packages/core)
- PostgreSQL backend storage
- Redis caching & BullMQ background jobs
- Bots system for automation

---

## Core Package Directory Structure

### Tier 0: Type Definitions (No Dependencies)

**`packages/fhirtypes/`**
- Pure TypeScript type definitions for FHIR R4 resources
- 214 `.d.ts` files generated from FHIR StructureDefinitions
- Exports: `Patient`, `Observation`, `Encounter`, `Bundle`, etc.

**`packages/definitions/`**
- FHIR StructureDefinitions, CodeSystems, ValueSets as JSON bundles

---

### Tier 1: Foundation (SDK & Utilities)

**`packages/core/` - MedplumClient & Core Utilities**
- **Main entry point**: `src/index.ts`
- **Key class**: `MedplumClient` (`src/client.ts`)

**Key Methods on MedplumClient:**
- `createResource<T>(resource: T)` (line 2239) - POST new resource
- `readResource<RT>(resourceType: RT, id: string)` (line 1921) - GET by ID
- `updateResource<T>(resource: T)` (line 2689) - PUT full resource update
- `executeBatch(bundle: Bundle)` (line 2866) - POST batch/transaction bundle
- `createResourceIfNoneExist<T>(resource, query)` (line 2288) - Conditional creation
- `upsertResource<T>(resource, query)` (line 2311) - PUT with conditional query
- `search<RT>(resourceType: RT, query?)` (line 1711) - Returns Bundle
- `searchResources<RT>(resourceType: RT, query?)` (line 1791) - Returns resource array
- `validateResource(resource)` (line 2787) - Validates against schema
- `startClientLogin(clientId, clientSecret)` (line 4081) - For service accounts

**Supporting modules:**
- `src/fhirpath/` - FHIRPath expression evaluator
- `src/fhirmapper/` - FHIR Mapping Language parser & transformer
- `src/utils.ts` - Utility functions (createReference, getReferenceString)
- `src/outcomes.ts` - FHIR OperationOutcome helpers

---

### Tier 2: FHIR Routing (Storage-Agnostic)

**`packages/fhir-router/`**
- `FhirRouter` (`src/fhirrouter.ts`) - Routes HTTP requests to FHIR operations
- `FhirRepository` (interface in `src/repo.ts`) - Storage abstraction
- `BatchProcessor` (`src/batch.ts`) - Handles batch/transaction bundles

---

### Tier 3: Server (PostgreSQL Implementation)

**`packages/server/src/fhir/`**
- `repo.ts` (~3600 lines) - PostgreSQL `Repository` class implementing `FhirRepository`
- `routes.ts` (~800 lines) - Express Router for FHIR endpoints
- `search.ts` (~2000 lines) - SQL query builder from FHIR search parameters
- `operations/` - 100+ custom operation handlers (one file per operation)

**`packages/server/src/`**
- `app.ts` - Express app factory with middleware stack
- `auth/` - OAuth 2.0, OpenID Connect, SMART-on-FHIR
- `bots/` - Bot execution (vmcontext.ts for sandboxed code)
- `workers/` - BullMQ background job processors

---

### CLI

**`packages/cli/src/`**
- `bulk.ts` - `medplum bulk import <filename>` reads NDJSON, batches via executeBatch()
  - Groups into 25 resources per batch by default
  - Uses `client.executeBatch()` with transaction type

---

## Example Projects (Import Patterns)

**`examples/medplum-demo-bots/src/sample-account-setup.ts`**
- Bot pattern: receives Patient, creates related resources via `medplum.createResource()` and `medplum.executeBatch()`

**`packages/examples/src/migration/migration-pipelines.ts`**
- Upsert pattern: `medplum.upsertResource(patientData, { identifier: 'system|value' })`
- Batch upsert: Bundle with PUT requests and conditional URLs
- Transaction: Atomic all-or-nothing bundle

**`examples/medplum-patient-intake-demo/src/bots/core/intake-utils.ts`**
- Transformation helpers for ContactPoint, HumanName, Address, Identifier, Coding

---

## Key Entry Points for Data Import

### 1. Via MedplumClient (Recommended for this project)
```typescript
import { MedplumClient } from '@medplum/core';

// Single resource
const patient = await client.createResource({ resourceType: 'Patient', ... });

// Batch (25 at a time)
const bundle: Bundle = {
  resourceType: 'Bundle', type: 'batch',
  entry: resources.map(r => ({
    request: { method: 'POST', url: r.resourceType },
    resource: r
  }))
};
const result = await client.executeBatch(bundle);

// Upsert (idempotent)
await client.upsertResource(patient, { identifier: 'system|value' });
```

### 2. Via CLI (`medplum bulk import file.ndjson`)
### 3. Via Bot (server-side processing)
### 4. Via REST API (POST /fhir/R4 with Bundle)

---

## Key Types for Import Pipeline

```typescript
// MedplumClient config
interface MedplumClientOptions {
  baseUrl?: string;
  clientId?: string;
  clientSecret?: string;
  accessToken?: string;
}

// Bundle for batch import
interface Bundle {
  resourceType: 'Bundle';
  type: 'batch' | 'transaction';
  entry: BundleEntry[];
}

// Patient resource
interface Patient {
  resourceType: 'Patient';
  identifier?: Identifier[];
  name?: HumanName[];
  telecom?: ContactPoint[];
  gender?: 'male' | 'female' | 'other' | 'unknown';
  birthDate?: string;
  address?: Address[];
  active?: boolean;
  deceasedBoolean?: boolean;
  deceasedDateTime?: string;
  communication?: PatientCommunication[];
  extension?: Extension[];
}
```

---

## Testing & Mocking

- **Framework**: Jest, co-located `*.test.ts` files
- **Mock client**: `@medplum/mock` provides in-memory FhirRepository
- **HTTP testing**: supertest / superwstest for server tests
- **Pattern**: Use `MockClient` from `@medplum/mock` for unit tests

---

## Quick Reference

| Task | Method | File |
|------|--------|------|
| Create Patient | `client.createResource(patient)` | client.ts:2239 |
| Batch Create | `client.executeBatch(bundle)` | client.ts:2866 |
| Upsert | `client.upsertResource(resource, query)` | client.ts:2311 |
| Search | `client.search('Patient', 'name=Alice')` | client.ts:1711 |
| Validate | `client.validateResource(resource)` | client.ts:2787 |
| Import NDJSON | `medplum bulk import file.ndjson` | bulk.ts |
