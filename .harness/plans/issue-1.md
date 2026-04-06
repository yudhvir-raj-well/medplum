## Implementation Plan for #1

### Overview

Build a standalone TypeScript importer module at `seeds/oscar/` that reads Oscar EMR demographic JSON, transforms each record into a FHIR R4 Patient resource following the field-level mapping specification, validates records through a 3-tier error model (clean/warned/rejected), upserts valid patients into Medplum via `MedplumClient`, and produces a JSON summary report.

### Files to Create/Modify

| File | Label | Purpose |
|---|---|---|
| `seeds/oscar/src/types.ts` | NEW | TypeScript interfaces for Oscar demographic record, import report, and pipeline context |
| `seeds/oscar/src/normalizer.ts` | NEW | Empty-string-to-null normalization (pre-processing step) |
| `seeds/oscar/src/validator.ts` | NEW | Record-level validation: rejection checks, warning accumulation |
| `seeds/oscar/src/transformer.ts` | NEW | Core mapping: Oscar record -> FHIR Patient resource |
| `seeds/oscar/src/reporter.ts` | NEW | Build the 3-tier summary report from pipeline results |
| `seeds/oscar/src/loader.ts` | NEW | Read and parse the JSON file, accept single object or array |
| `seeds/oscar/src/uploader.ts` | NEW | Upsert FHIR Patient resources to Medplum via MedplumClient |
| `seeds/oscar/src/index.ts` | NEW | Main orchestrator: load -> normalize -> validate -> transform -> upload -> report |
| `seeds/oscar/tsconfig.json` | NEW | TypeScript configuration extending root tsconfig |
| `seeds/oscar/package.json` | NEW | Package metadata with dependency on @medplum/core and @medplum/fhirtypes |
| `seeds/oscar/demographic.json` | EXISTS | Seed data (20 records) -- no changes |

### Module Breakdown

#### 1. `types.ts` -- Type Definitions

**Purpose:** Define TypeScript interfaces used across all modules.

**Key types:**
- `OscarDemographic` -- Interface matching the Oscar JSON structure (all 35+ fields). Every field is typed as `string | null` except `demographic_no` (number), `consentToUseEmailForCare` and `consentToUseEmailForEOrder` (number | null).
- `ImportResult` -- Wrapper for a single record's pipeline result:
  ```
  { status: 'clean' | 'warned' | 'rejected', record_id: string, warnings: string[], patient?: Patient, original_data: OscarDemographic }
  ```
- `ImportReport` -- The final summary report structure:
  ```
  { summary: { total, clean, warned, rejected }, warned: [...], rejected: [...] }
  ```
- `ImportReportEntry` -- `{ record_id: string, reasons: string[], original_data: OscarDemographic }`

**Dependencies:** `@medplum/fhirtypes` (for `Patient` type reference)

#### 2. `normalizer.ts` -- Empty String Normalization

**Purpose:** Pre-process each Oscar record by converting all empty strings (`""`) to `null`. This is a silent/clean-tier operation.

**Input:** Raw `OscarDemographic` object  
**Output:** Normalized `OscarDemographic` object (same type, `""` replaced with `null`)

**Key logic:**
- Iterate over all keys of the record.
- If the value is the empty string `""`, set it to `null`.
- Return a shallow copy with normalized values.
- Do NOT log or accumulate warnings -- this is a clean operation.

**Error handling:** None -- this is a pure transformation with no failure mode.

#### 3. `validator.ts` -- Record Validation

**Purpose:** Check each normalized record for rejection conditions and accumulate warnings.

**Input:** Normalized `OscarDemographic` object  
**Output:** `{ rejected: boolean, rejectionReasons: string[], warnings: string[] }`

**Key logic:**

*Rejection checks (any one = reject entire record):*
- If `hin` is `null` -> reject with reason `"Missing hin (health card number)"`

*Warning checks (record still imports, just flagged):*
- If `hc_type` differs from `province` (both non-null, case-insensitive compare) -> warn `"hc_type '{hc_type}' does not match province '{province}'"`
- If birthDate will be partial (see `compose_birth_date` logic below):
  - `year_of_birth` present but `month_of_birth` null -> warn `"Partial date of birth: missing month and day"`
  - `year_of_birth` and `month_of_birth` present but `date_of_birth` null -> warn `"Partial date of birth: missing day"`
- For each of the 7 warning-extension fields, if present (non-null): generate a warning:
  - `citizenship` -> `"Field 'citizenship' stored as extension (no standard FHIR mapping)"`
  - `country_of_origin` -> `"Field 'country_of_origin' stored as extension (no standard FHIR mapping)"`
  - `sourceOfIncome` -> `"Field 'sourceOfIncome' stored as extension (no standard FHIR mapping)"`
  - `children` -> `"Field 'children' stored as extension (no standard FHIR mapping)"`
  - `previousAddress` -> `"Field 'previousAddress' stored as extension (no standard FHIR mapping)"`
  - `consentToUseEmailForCare` -> `"Field 'consentToUseEmailForCare' stored as extension (no standard FHIR mapping)"`
  - `consentToUseEmailForEOrder` -> `"Field 'consentToUseEmailForEOrder' stored as extension (no standard FHIR mapping)"`

**Error handling:** Returns structured result; never throws.

#### 4. `transformer.ts` -- Oscar-to-FHIR Mapping

**Purpose:** Convert one validated, normalized Oscar record into a FHIR R4 `Patient` resource. This is the core of the importer and implements every mapping from the spec.

**Input:** Normalized `OscarDemographic` object (already passed validation as non-rejected)  
**Output:** `Patient` resource object

**Key logic -- each mapping implemented as a focused helper function:**

**`buildIdentifiers(record)`** -> `Identifier[]`
1. **Oscar demographic_no identifier** (always present):
   - system: `https://oscar-emr.com/fhir/sid/demographic-no`
   - value: `String(record.demographic_no)`
   - type.coding: `[{ system: "http://terminology.hl7.org/CodeSystem/v2-0203", code: "MR", display: "Medical record number" }]`

2. **Health card identifier** (hin is guaranteed non-null at this point since rejected records are filtered):
   - system: if `hc_type` is non-null, `https://fhir.infoway-inforoute.ca/NamingSystem/ca-{hc_type_lower}-patient-hcn`; else `https://fhir.infoway-inforoute.ca/NamingSystem/ca-patient-hcn`
   - value: if `ver` is non-null, `"{hin}-{ver}"`; else `"{hin}"`
   - type.coding: `[{ system: "http://terminology.hl7.org/CodeSystem/v2-0203", code: "JHN", display: "Jurisdictional health number" }]`
   - period.start: `eff_date` if present
   - period.end: `end_date` if present
   - Omit `period` object entirely if neither `eff_date` nor `end_date` is present

3. **SIN identifier** (conditional):
   - Only if `sin` is non-null
   - system: `https://fhir.infoway-inforoute.ca/NamingSystem/ca-sin`
   - value: `sin`
   - type.coding: `[{ system: "http://terminology.hl7.org/CodeSystem/v2-0203", code: "SB", display: "Social Beneficiary Identifier" }]`

**`buildNames(record)`** -> `HumanName[]`
1. **Official name** (always present):
   - use: `"official"`
   - family: `last_name` (keep original casing)
   - given: `[first_name]` (single entry, do NOT split on spaces)
   - prefix: `[title]` only if `title` is non-null; omit `prefix` if null

2. **Nickname** (conditional):
   - Only if `pref_name` is non-null
   - use: `"nickname"`, given: `[pref_name]`

3. **Old name / alias** (conditional):
   - Only if `alias` is non-null
   - use: `"old"`, text: `alias`

**`mapGender(sex)`** -> `string`
- `"M"` -> `"male"`, `"F"` -> `"female"`, `"T"` -> `"other"`, `"O"` -> `"other"`
- `null` / unrecognized -> `"unknown"`

**`buildGenderIdentityExtension(record)`** -> `Extension | null`
- Only when `sex === "T"`
- url: `http://hl7.org/fhir/StructureDefinition/patient-genderIdentity`
- valueCodeableConcept: `{ coding: [{ system: "http://hl7.org/fhir/gender-identity", code: "non-binary", display: record.sexDesc }], text: record.sexDesc }`

**`composeBirthDate(record)`** -> `string | undefined`
- If `year_of_birth` is null -> return `undefined` (omit)
- If `month_of_birth` is null -> return `year_of_birth` (e.g., `"1975"`)
- If `date_of_birth` is null -> return `"{year}-{month_padded}"` (e.g., `"1975-07"`)
- Else -> return `"{year}-{month_padded}-{day_padded}"` (e.g., `"1985-07-15"`)
- Pad month and day to 2 digits with `String.prototype.padStart(2, '0')`

**`buildAddress(record)`** -> `Address[] | undefined`
- If all of `address`, `city`, `province`, `postal` are null -> return `undefined`
- Otherwise build `{ use: "home", type: "physical", country: "CA" }` and conditionally add:
  - `line: [record.address]` if `address` is non-null
  - `city: record.city` if non-null
  - `state: record.province` if non-null
  - `postalCode: record.postal` if non-null

**`buildTelecom(record)`** -> `ContactPoint[] | undefined`
- Build array from up to 3 entries:
  - `phone` -> `{ system: "phone", value: phone, use: "home" }`
  - `phone2` -> `{ system: "phone", value: phone2, use: "work" }`
  - `email` -> `{ system: "email", value: email, use: "home" }`
- Each only included if source value is non-null
- Return `undefined` if array is empty

**`buildCommunication(record)`** -> `PatientCommunication[] | undefined`
- Build array from up to 2 entries:
  - `spoken_lang` -> `{ language: { text: spoken_lang }, preferred: false }`
  - `official_lang` -> `{ language: { text: official_lang }, preferred: true }`
- Each only included if source value is non-null
- Return `undefined` if array is empty
- Note: if `spoken_lang` is absent but `official_lang` is present, `official_lang` naturally becomes `communication[0]` since the array only has one entry

**`deriveActiveStatus(patient_status)`** -> `boolean`
- `"AC"` -> `true`, `"IN"` -> `false`, `"DE"` -> `false`
- `null` / unrecognized -> `true` (default)

**`deriveDeceased(record)`** -> `{ deceasedBoolean?: boolean, deceasedDateTime?: string }`
- Only applies when `patient_status === "DE"`
- If `patient_status_date` is non-null -> return `{ deceasedDateTime: patient_status_date }`
- If `patient_status_date` is null -> return `{ deceasedBoolean: true }`
- Otherwise (patient_status is not "DE") -> return `{}`
- Never set both (they are mutually exclusive in FHIR)

**`buildExtensions(record)`** -> `Extension[] | undefined`
- Build array of extensions, each only included when the source field is non-null:

  *Warning-generating extensions (valueString):*
  - `citizenship` -> `{ url: "https://oscar-emr.com/fhir/StructureDefinition/citizenship", valueString: citizenship }`
  - `country_of_origin` -> `{ url: "https://oscar-emr.com/fhir/StructureDefinition/country-of-origin", valueString: country_of_origin }`
  - `sourceOfIncome` -> `{ url: "https://oscar-emr.com/fhir/StructureDefinition/source-of-income", valueString: sourceOfIncome }`
  - `children` -> `{ url: "https://oscar-emr.com/fhir/StructureDefinition/children", valueString: children }`
  - `previousAddress` -> `{ url: "https://oscar-emr.com/fhir/StructureDefinition/previous-address", valueString: previousAddress }`

  *Warning-generating extensions (valueBoolean):*
  - `consentToUseEmailForCare` (non-null) -> `{ url: "https://oscar-emr.com/fhir/StructureDefinition/consent-to-use-email-for-care", valueBoolean: Boolean(consentToUseEmailForCare) }` (1 -> true, 0 -> false)
  - `consentToUseEmailForEOrder` (non-null) -> `{ url: "https://oscar-emr.com/fhir/StructureDefinition/consent-to-use-email-for-eorder", valueBoolean: Boolean(consentToUseEmailForEOrder) }` (1 -> true, 0 -> false)

  *Non-warning extensions:*
  - `date_joined` -> `{ url: "https://oscar-emr.com/fhir/StructureDefinition/date-joined", valueDate: date_joined }`
  - `roster_status` -> `{ url: "https://oscar-emr.com/fhir/StructureDefinition/roster-status", valueString: roster_status }`
  - `roster_date` -> `{ url: "https://oscar-emr.com/fhir/StructureDefinition/roster-date", valueDate: roster_date }`
  - `roster_termination_date` -> `{ url: "https://oscar-emr.com/fhir/StructureDefinition/roster-termination-date", valueDate: roster_termination_date }`
  - `roster_termination_reason` -> `{ url: "https://oscar-emr.com/fhir/StructureDefinition/roster-termination-reason", valueString: roster_termination_reason }`

  *Gender identity extension (conditional, added here):*
  - If `sex === "T"`, prepend the genderIdentity extension from `buildGenderIdentityExtension()`

- Return `undefined` if array is empty

**`transformRecord(record)`** -> `Patient`
- Assemble the Patient from all helpers:
  ```typescript
  const patient: Patient = {
    resourceType: 'Patient',
    identifier: buildIdentifiers(record),
    name: buildNames(record),
    gender: mapGender(record.sex),
    active: deriveActiveStatus(record.patient_status),
    ...deriveDeceased(record),
  };
  ```
- Conditionally set: `birthDate`, `address`, `telecom`, `communication`, `extension` (only if non-undefined)

**Error handling:** This module only receives validated (non-rejected) records. It should never throw. If a field combination is unexpected, it should degrade gracefully (omit the field).

**Dependencies:** `@medplum/fhirtypes` for `Patient`, `Identifier`, `HumanName`, `Address`, `ContactPoint`, `Extension`, `PatientCommunication` types.

#### 5. `reporter.ts` -- Summary Report Builder

**Purpose:** Aggregate pipeline results into the final 3-tier JSON report.

**Input:** Array of `ImportResult` objects  
**Output:** `ImportReport` object

**Key logic:**
- Count totals by status (clean/warned/rejected)
- For `warned` entries: collect `{ record_id, reasons: warnings, original_data }`
- For `rejected` entries: collect `{ record_id, reasons: rejectionReasons, original_data }`
- Clean entries are not listed individually, only counted

**Error handling:** None -- pure data aggregation.

#### 6. `loader.ts` -- JSON File Loader

**Purpose:** Read the Oscar demographic JSON file from disk and parse it.

**Input:** File path string  
**Output:** `OscarDemographic[]` (always an array)

**Key logic:**
- Read the file using `fs.readFileSync` (or `fs.promises.readFile` for async)
- `JSON.parse()` the content
- If the parsed result is a single object (not an array), wrap it in an array: `Array.isArray(data) ? data : [data]`
- Return the array of `OscarDemographic` objects

**Error handling:** Throw with a clear message if file not found or JSON parse fails.

#### 7. `uploader.ts` -- Medplum API Uploader

**Purpose:** Upsert FHIR Patient resources into Medplum via `MedplumClient`.

**Input:** `MedplumClient` instance, array of `Patient` resources  
**Output:** void (or array of API responses for logging)

**Key logic:**
- For each Patient, call `client.upsertResource(patient, query)` where the query matches on the Oscar `demographic_no` identifier:
  ```
  { identifier: 'https://oscar-emr.com/fhir/sid/demographic-no|{demographic_no}' }
  ```
- This ensures idempotent re-imports: running the importer twice updates existing records rather than creating duplicates.
- Process one at a time (sequential) to keep error handling simple and avoid overwhelming the server with 20 records. Batching is not needed for this dataset size.
- If an individual upsert fails, log the error but continue with remaining records (do not abort the batch). The failed record should be tracked but this is an API-level failure, distinct from a data-level rejection.

**Error handling:**
- Catch API errors per-record, log them, and continue.
- Return a summary of successes and failures.

**Dependencies:** `@medplum/core` for `MedplumClient`.

#### 8. `index.ts` -- Main Orchestrator

**Purpose:** Wire all modules together into an end-to-end pipeline. This is the entry point.

**Input:** Command-line arguments or programmatic call with config (file path, Medplum connection details)  
**Output:** Writes the import summary report to stdout (and optionally to a file)

**Key logic (pipeline flow):**

```
1. LOAD:       Read JSON file via loader.ts
2. NORMALIZE:  For each record, run normalizer to convert "" -> null
3. VALIDATE:   For each normalized record, run validator
                - If rejected -> add to rejected list, skip to next
                - If valid -> continue with accumulated warnings
4. TRANSFORM:  For each valid record, run transformer -> FHIR Patient
5. UPLOAD:     For each Patient, upsert via uploader
6. REPORT:     Build summary report from all results, print/return it
```

**MedplumClient setup:**
- Accept environment variables or CLI args for: `MEDPLUM_BASE_URL`, `MEDPLUM_CLIENT_ID`, `MEDPLUM_CLIENT_SECRET` (or `MEDPLUM_ACCESS_TOKEN`)
- Default `MEDPLUM_BASE_URL` to `http://localhost:8103/`
- Authenticate using `client.startClientLogin(clientId, clientSecret)` or set the access token directly
- The script can be run with: `npx ts-node seeds/oscar/src/index.ts` or `npx tsx seeds/oscar/src/index.ts`

**Error handling:** Top-level try/catch; print error and exit with non-zero code.

**Dependencies:** All other modules, `@medplum/core`.

### Data Quality Handling

| Condition | Tier | How it is handled |
|---|---|---|
| Empty strings (`""`) in any field | **Clean** | `normalizer.ts` converts to `null` before any other processing. Silent, no log entry. |
| `sex = "T"` | **Clean** | `transformer.ts` maps to `gender: "other"` and adds genderIdentity extension. No warning. |
| `patient_status = "DE"` | **Clean** | `transformer.ts` sets `active: false` and either `deceasedBoolean: true` (no date) or `deceasedDateTime` (with date). No warning. |
| `patient_status = "IN"` | **Clean** | `transformer.ts` sets `active: false`. No warning. |
| ALL CAPS names | **Clean** | `transformer.ts` preserves original casing. No warning. |
| `hc_type` / `province` mismatch | **Warned** | `validator.ts` detects mismatch, adds warning reason. Record imports normally. |
| Partial birth date (missing month/day) | **Warned** | `validator.ts` detects partial date, adds warning reason. `transformer.ts` produces valid FHIR partial date. |
| Any of 7 extension fields present | **Warned** | `validator.ts` checks each of the 7 warning-extension fields. For each non-null field, adds a warning reason. `transformer.ts` stores the value as an extension. |
| Missing `hin` | **Rejected** | `validator.ts` returns `rejected: true`. Record is excluded from transformation and upload. Appears in report with original data. |

### Warning Accumulation Flow for a Single Record

```
Record enters pipeline
  |
  v
normalizer.ts: "" -> null (silent, clean)
  |
  v
validator.ts:
  1. Check hin -> null? REJECT, stop here
  2. Check hc_type vs province mismatch -> add warning if different
  3. Check birthDate completeness -> add warning if partial
  4. Check 7 extension fields -> add warning for each non-null
  |
  Result: { rejected: false, warnings: [...] }
  |
  v
transformer.ts: build Patient (warnings do not affect transformation)
  |
  v
Classify: warnings.length === 0 ? "clean" : "warned"
```

### Patterns to Follow

1. **Apache-2.0 license header**: Every `.ts` file starts with:
   ```
   // SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
   // SPDX-License-Identifier: Apache-2.0
   ```

2. **Import style**: Use `type` imports for type-only references:
   ```typescript
   import type { Patient, Identifier } from '@medplum/fhirtypes';
   import type { MedplumClient } from '@medplum/core';
   ```

3. **Upsert pattern**: Follow the example in `packages/examples/src/migration/migration-pipelines.ts` for `client.upsertResource()` usage with identifier-based matching.

4. **Batch pattern**: Follow `packages/cli/src/bulk.ts` for sequential processing with error handling per entry.

5. **Coding style**: Strict TypeScript, no `any` types, single quotes, 120-char line width, es5 trailing commas.

6. **Pure functions**: All transform/validate functions are pure (no side effects, no global state) for testability.

7. **Type definitions from `@medplum/fhirtypes`**: Use the generated types (`Patient`, `Identifier`, `HumanName`, `Address`, `ContactPoint`, `Extension`, `PatientCommunication`, `CodeableConcept`, `Coding`, `Period`) rather than inline object shapes.

### tsconfig.json for seeds/oscar

```json
{
  "extends": "../../tsconfig.json",
  "compilerOptions": {
    "rootDir": "src",
    "outDir": "dist",
    "resolveJsonModule": true
  },
  "include": ["src/**/*.ts"]
}
```

### package.json for seeds/oscar

Minimal package.json with scripts for running the importer:

```json
{
  "name": "@medplum/oscar-seed",
  "version": "0.0.1",
  "private": true,
  "scripts": {
    "start": "tsx src/index.ts",
    "import": "tsx src/index.ts ../demographic.json"
  },
  "dependencies": {
    "@medplum/core": "workspace:*",
    "@medplum/fhirtypes": "workspace:*"
  },
  "devDependencies": {
    "tsx": "^4.0.0"
  }
}
```

### Expected Seed Data Outcomes (Verification)

After running against `seeds/oscar/demographic.json` (20 records):

| Metric | Count |
|---|---|
| Total | 20 |
| Clean | 1 (demographic_no: 42 -- MURPHY) |
| Warned | 17 |
| Rejected | 2 (demographic_no: 31 -- AL-RASHID, 33 -- DOE) |

### Open Questions

1. **LEBLANC (demographic_no 36) deceased handling**: The ticket acceptance criteria state "confirm `deceasedBoolean: true`" but the record has `patient_status_date: "2025-12-01"`. Per the mapping spec, when `patient_status == "DE"` AND `patient_status_date` is present, we should use `deceasedDateTime: "2025-12-01"` (not `deceasedBoolean`). **Decision: Follow the mapping spec** -- use `deceasedDateTime` when `patient_status_date` is available, `deceasedBoolean: true` only when the date is absent. The mapping spec is more precise than the ticket prose.

2. **Authentication for local development**: The default Medplum Docker setup uses `admin@example.com` / `medplum_admin`. The importer needs either a client credentials flow (client ID/secret) or a pre-obtained access token. For simplicity, the importer should accept `MEDPLUM_ACCESS_TOKEN` as an environment variable, obtained via logging into the Medplum app and creating a ClientApplication. The index.ts module should document this setup step.

3. **Batch size**: With only 20 records, individual upserts (one HTTP request per record) are fine. No batch/transaction bundle is needed, and upsert semantics require individual requests anyway (batch PUT with conditional URL is possible but adds complexity). Keep it simple: sequential upserts.

4. **hc_type normalization in system URL**: The mapping spec says `hc_type_lower = lowercase(hc_type)`. So `"ON"` becomes `ca-on-patient-hcn`, `"AB"` becomes `ca-ab-patient-hcn`, etc. Confirm this is correct by noting the spec explicitly says "hc_type_lower = lowercase(hc_type)".

5. **`alias` condition nuance**: The mapping spec says condition is "alias is non-null" (not "non-null and non-empty"). After normalization, empty strings become null, so effectively this means: if alias was originally a non-empty, non-null string, include it. This is consistent with the normalizer handling.
