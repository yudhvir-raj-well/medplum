# Mapping Spec: Issue #1 -- Oscar EMR Demographic to FHIR Patient

## Overview

| Property | Value |
|---|---|
| Source System | Oscar EMR |
| Source Format | JSON array of demographic objects |
| Source File | `seeds/oscar/demographic.json` |
| Target FHIR Resource | Patient (R4) |
| Record Count | 20 |
| Expected Clean | 1 |
| Expected Warned | 17 |
| Expected Rejected | 2 |

## Identifiers (Patient.identifier)

Three identifier types are produced per record:

### 1. Oscar Demographic Number (always present)

| Property | Value |
|---|---|
| System | `https://oscar-emr.com/fhir/sid/demographic-no` |
| Type Code | `MR` (Medical record number) |
| Source | `demographic_no` (integer, cast to string) |

### 2. Provincial Health Card Number (required -- missing = rejection)

| Property | Value |
|---|---|
| System | `https://fhir.infoway-inforoute.ca/NamingSystem/ca-{hc_type}-patient-hcn` |
| Type Code | `JHN` (Jurisdictional health number) |
| Source | `hin` (value), `ver` (appended as `-{ver}` if present), `hc_type` (drives system URL) |
| Period | `eff_date` -> period.start, `end_date` -> period.end |

If `hin` is null or empty, the entire record is **rejected**.

If `hc_type` is null, use generic system `https://fhir.infoway-inforoute.ca/NamingSystem/ca-patient-hcn`.

### 3. Social Insurance Number (optional)

| Property | Value |
|---|---|
| System | `https://fhir.infoway-inforoute.ca/NamingSystem/ca-sin` |
| Type Code | `SB` (Social Beneficiary Identifier) |
| Source | `sin` |

Only included when `sin` is non-null and non-empty.

## Names (Patient.name)

Up to three name entries:

| Index | Use | Source Fields | Condition |
|---|---|---|---|
| 0 | `official` | `last_name` -> family, `first_name` -> given[0], `title` -> prefix[0] | Always present. Prefix omitted if title is null/empty. Keep ALL CAPS casing. |
| 1 | `nickname` | `pref_name` -> given[0] | Only if pref_name is non-null and non-empty |
| 2 | `old` | `alias` -> text | Only if alias is non-null |

Important: `first_name` may contain spaces (e.g., "MARIA GUADALUPE"). Do NOT split -- keep as a single `given` entry.

## Gender and Gender Identity

| Source | Target | Logic |
|---|---|---|
| `sex` = "M" | `Patient.gender` = "male" | Direct map |
| `sex` = "F" | `Patient.gender` = "female" | Direct map |
| `sex` = "T" | `Patient.gender` = "other" | Also add genderIdentity extension |
| `sex` = null/empty | `Patient.gender` = "unknown" | Fallback |

When `sex` = "T", add extension:
- URL: `http://hl7.org/fhir/StructureDefinition/patient-genderIdentity`
- valueCodeableConcept: code `non-binary` from system `http://hl7.org/fhir/gender-identity`, display = `sexDesc` value

## Birth Date (Patient.birthDate)

Composed from three separate fields: `year_of_birth`, `month_of_birth`, `date_of_birth`.

| Scenario | Output | Warning? |
|---|---|---|
| All three present | `YYYY-MM-DD` | No |
| Missing day only | `YYYY-MM` | Yes |
| Missing month and day | `YYYY` | Yes |
| Missing year | Omit entirely | No |

Pad month/day to 2 digits.

## Address (Patient.address[0])

| Source | Target |
|---|---|
| `address` | line[0] |
| `city` | city |
| `province` | state |
| `postal` | postalCode |
| (hardcoded) | country = "CA" |

Only include if at least one component is non-null/non-empty. Use `home` and `physical`.

## Telecom (Patient.telecom)

| Source | System | Use | Condition |
|---|---|---|---|
| `phone` | phone | home | Non-null/non-empty |
| `phone2` | phone | work | Non-null/non-empty |
| `email` | email | home | Non-null/non-empty |

## Communication (Patient.communication)

| Source | Preferred | Condition |
|---|---|---|
| `spoken_lang` | false | Non-null/non-empty |
| `official_lang` | true | Non-null/non-empty |

Use `language.text` with the free-text language name. Do NOT attempt BCP-47 code mapping.

If `spoken_lang` is absent but `official_lang` is present, `official_lang` becomes `communication[0]`.

## Patient Status (active / deceased)

| patient_status | Patient.active | Patient.deceasedBoolean | Patient.deceasedDateTime |
|---|---|---|---|
| "AC" | true | -- | -- |
| "IN" | false | -- | -- |
| "DE" | false | true (if no date) | patient_status_date (if present) |
| null/empty | true (default) | -- | -- |

`deceasedBoolean` and `deceasedDateTime` are mutually exclusive.

## Extensions (Oscar-specific)

All use the URL pattern `https://oscar-emr.com/fhir/StructureDefinition/{name}`.

### Warning-generating extensions

These fields have no standard FHIR mapping. They are stored as extensions and the record is classified as "warned".

| Source Field | Extension URL Suffix | Value Type | Example |
|---|---|---|---|
| `citizenship` | `citizenship` | valueString | "Canadian", "Permanent Resident" |
| `country_of_origin` | `country-of-origin` | valueString | "CA", "IN", "SY" |
| `sourceOfIncome` | `source-of-income` | valueString | "Employment", "Pension" |
| `children` | `children` | valueString | "Emeka (2012), Adaeze (2015)" |
| `previousAddress` | `previous-address` | valueString | "22 Keele St, Toronto ON M6P2K1" |
| `consentToUseEmailForCare` | `consent-to-use-email-for-care` | valueBoolean | 1 -> true |
| `consentToUseEmailForEOrder` | `consent-to-use-email-for-eorder` | valueBoolean | 1 -> true |

### Non-warning extensions (Oscar metadata)

| Source Field | Extension URL Suffix | Value Type |
|---|---|---|
| `date_joined` | `date-joined` | valueDate |
| `roster_status` | `roster-status` | valueString |
| `roster_date` | `roster-date` | valueDate |
| `roster_termination_date` | `roster-termination-date` | valueDate |
| `roster_termination_reason` | `roster-termination-reason` | valueString |

### Health card validity (on identifier, not extension)

| Source Field | Target |
|---|---|
| `eff_date` | Health card identifier period.start |
| `end_date` | Health card identifier period.end |

## Province / hc_type Mismatch Warning

When `hc_type` differs from `province`, the record is imported but flagged as warned.

Seed data example: demographic_no 30 has `hc_type: "AB"` but `province: "ON"`.

## Empty String Handling

All empty strings (`""`) across all fields are treated as null. This is a silent normalization (clean tier). Apply this normalization before any other field evaluation.

## Error Categorization Summary

### Clean (silent, no log entry)
- Empty strings treated as null
- sex "T" mapped correctly with extension
- Deceased/inactive status mapped correctly
- ALL CAPS names preserved

### Warned (imported, logged)
- hc_type/province mismatch
- Partial birth dates
- Any of the 7 warning-extension fields populated (citizenship, country_of_origin, sourceOfIncome, children, previousAddress, consentToUseEmailForCare, consentToUseEmailForEOrder)

### Rejected (not imported, logged with original data)
- Missing `hin` (null or empty)

## Expected Seed Data Outcomes

| demographic_no | Name | Outcome | Reasons |
|---|---|---|---|
| 25 | SHARMA | Warned | citizenship, country_of_origin, sourceOfIncome extensions |
| 26 | TREMBLAY | Warned | citizenship, country_of_origin extensions |
| 27 | CHEN | Warned | country_of_origin extension |
| 28 | O'BRIEN | Warned | citizenship, sourceOfIncome, country_of_origin extensions |
| 29 | WILLIAMS-NAKAMURA | Warned | citizenship, country_of_origin extensions (sex=T mapping itself is clean) |
| 30 | BLACKFOOT | Warned | hc_type/province mismatch, citizenship, country_of_origin extensions |
| 31 | AL-RASHID | **Rejected** | hin is null |
| 32 | PATEL | Warned | citizenship, country_of_origin extensions (patient_status=IN is clean) |
| 33 | DOE | **Rejected** | hin is null |
| 34 | NGUYEN | Warned | citizenship, country_of_origin extensions |
| 35 | MACDONALD | Warned | citizenship, country_of_origin extensions |
| 36 | LEBLANC | Warned | citizenship, country_of_origin extensions (patient_status=DE is clean) |
| 37 | KIM | Warned | citizenship, country_of_origin extensions |
| 38 | PETROV | Warned | partial birthDate (year only), country_of_origin extension |
| 39 | RODRIGUEZ | Warned | citizenship, country_of_origin extensions |
| 40 | SMITH | Warned | citizenship, country_of_origin, consentToUseEmailForCare, consentToUseEmailForEOrder extensions |
| 41 | TOOTOO | Warned | citizenship, country_of_origin extensions |
| 42 | MURPHY | Clean | all empty strings treated as null, no warn-extension fields populated |
| 43 | OKAFOR | Warned | citizenship, country_of_origin, children, previousAddress extensions |
| 44 | SINGH | Warned | citizenship, country_of_origin extensions |

## Deduplication Strategy

Match on `demographic_no` identifier (system: `https://oscar-emr.com/fhir/sid/demographic-no`). Each Oscar demographic record maps to exactly one FHIR Patient resource. On re-import, update the existing Patient if the identifier matches.

## Output Report Format

```json
{
  "summary": { "total": 20, "clean": 1, "warned": 17, "rejected": 2 },
  "warned": [
    { "record_id": "25", "reasons": ["..."], "original_data": {} }
  ],
  "rejected": [
    { "record_id": "31", "reasons": ["Missing hin (health card number)"], "original_data": {} },
    { "record_id": "33", "reasons": ["Missing hin (health card number)"], "original_data": {} }
  ]
}
```
