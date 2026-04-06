// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import type { Address, CodeableConcept, ContactPoint, Extension, HumanName, Identifier, Patient } from '@medplum/fhirtypes';
import type { NormalizedDemographic } from './types.js';

/** Base URL for Oscar-specific FHIR extensions */
const OSCAR_EXT_BASE = 'https://oscar-emr.com/fhir/StructureDefinition';

/** Standard FHIR patient-genderIdentity extension URL */
const GENDER_IDENTITY_EXT_URL = 'http://hl7.org/fhir/StructureDefinition/patient-genderIdentity';

/**
 * Transform a normalized Oscar demographic record into a FHIR R4 Patient resource.
 * Assumes the record has passed validation (i.e., hin is present).
 */
export function transform(record: NormalizedDemographic): Patient {
  const patient: Patient = {
    resourceType: 'Patient',
    identifier: buildIdentifiers(record),
    name: buildNames(record),
    gender: mapGender(record.sex),
    birthDate: buildBirthDate(record),
    active: mapActive(record.patient_status),
  };

  // Deceased status
  const deceased = mapDeceased(record);
  if (deceased.deceasedBoolean !== undefined) {
    patient.deceasedBoolean = deceased.deceasedBoolean;
  }
  if (deceased.deceasedDateTime !== undefined) {
    patient.deceasedDateTime = deceased.deceasedDateTime;
  }
  if (deceased.active !== undefined) {
    patient.active = deceased.active;
  }

  // Address
  const address = buildAddress(record);
  if (address) {
    patient.address = [address];
  }

  // Telecom
  const telecom = buildTelecom(record);
  if (telecom.length > 0) {
    patient.telecom = telecom;
  }

  // Communication
  const communication = buildCommunication(record);
  if (communication.length > 0) {
    patient.communication = communication;
  }

  // Extensions
  const extensions = buildExtensions(record);
  if (extensions.length > 0) {
    patient.extension = extensions;
  }

  return patient;
}

/**
 * Build FHIR identifiers from Oscar demographic fields.
 *
 * - demographic_no -> MR (Medical Record) identifier
 * - hin + ver -> JHN (Jurisdictional Health Number) identifier, keyed by hc_type
 * - sin -> SB (Social Beneficiary) identifier
 */
function buildIdentifiers(record: NormalizedDemographic): Identifier[] {
  const identifiers: Identifier[] = [];

  // demographic_no as MR identifier
  identifiers.push({
    system: 'https://oscar-emr.com/fhir/NamingSystem/demographic-no',
    type: {
      coding: [
        {
          system: 'http://terminology.hl7.org/CodeSystem/v2-0203',
          code: 'MR',
          display: 'Medical record number',
        },
      ],
    },
    value: String(record.demographic_no),
  });

  // hin + ver as JHN identifier (health insurance number)
  if (record.hin !== null) {
    const hinIdentifier: Identifier = {
      system: buildHealthCardSystem(record.hc_type),
      type: {
        coding: [
          {
            system: 'http://terminology.hl7.org/CodeSystem/v2-0203',
            code: 'JHN',
            display: 'Jurisdictional health number',
          },
        ],
      },
      value: record.ver !== null ? `${record.hin}-${record.ver}` : record.hin,
    };
    identifiers.push(hinIdentifier);
  }

  // sin as SB identifier (Social Beneficiary)
  if (record.sin !== null) {
    identifiers.push({
      system: 'https://fhir.infoway-inforoute.ca/NamingSystem/ca-sin',
      type: {
        coding: [
          {
            system: 'http://terminology.hl7.org/CodeSystem/v2-0203',
            code: 'SB',
            display: 'Social Beneficiary Identifier',
          },
        ],
      },
      value: record.sin,
    });
  }

  return identifiers;
}

/**
 * Build the health card system URI from hc_type province code.
 */
function buildHealthCardSystem(hcType: string | null): string {
  if (hcType !== null) {
    return `https://fhir.infoway-inforoute.ca/NamingSystem/ca-${hcType.toLowerCase()}-patient-hcn`;
  }
  return 'https://fhir.infoway-inforoute.ca/NamingSystem/ca-patient-hcn';
}

/**
 * Build FHIR HumanName entries.
 *
 * - name[0]: official name (first_name, last_name, title)
 * - name[1]: nickname (pref_name) if present
 * - name[2]: old name (alias) if present
 */
function buildNames(record: NormalizedDemographic): HumanName[] {
  const names: HumanName[] = [];

  // Official name
  const officialName: HumanName = {
    use: 'official',
    family: record.last_name ?? undefined,
    given: record.first_name !== null ? [record.first_name] : undefined,
    prefix: record.title !== null ? [record.title] : undefined,
  };
  names.push(officialName);

  // Nickname (pref_name)
  if (record.pref_name !== null) {
    names.push({
      use: 'nickname',
      given: [record.pref_name],
    });
  }

  // Old name (alias)
  if (record.alias !== null) {
    names.push({
      use: 'old',
      text: record.alias,
    });
  }

  return names;
}

/**
 * Map Oscar sex field to FHIR administrative gender.
 * M -> male, F -> female, T -> other
 */
function mapGender(sex: string | null): Patient['gender'] {
  switch (sex) {
    case 'M':
      return 'male';
    case 'F':
      return 'female';
    case 'T':
      return 'other';
    default:
      return 'unknown';
  }
}

/**
 * Build FHIR birthDate from year/month/day components.
 * Supports partial dates per FHIR spec:
 *   - "1975" (year only)
 *   - "1975-07" (year + month)
 *   - "1975-07-15" (full date)
 */
function buildBirthDate(record: NormalizedDemographic): string | undefined {
  if (record.year_of_birth === null) {
    return undefined;
  }

  let date = record.year_of_birth;

  if (record.month_of_birth !== null) {
    date += `-${record.month_of_birth.padStart(2, '0')}`;
    if (record.date_of_birth !== null) {
      date += `-${record.date_of_birth.padStart(2, '0')}`;
    }
  }

  return date;
}

/**
 * Map patient_status to active flag.
 * AC -> true, IN -> false, DE -> false
 */
function mapActive(patientStatus: string | null): boolean {
  switch (patientStatus) {
    case 'AC':
      return true;
    case 'IN':
      return false;
    case 'DE':
      return false;
    default:
      return true;
  }
}

/**
 * Map deceased status from patient_status.
 * DE -> deceasedBoolean: true, active: false
 * If patient_status_date is available for DE, use deceasedDateTime.
 */
function mapDeceased(
  record: NormalizedDemographic
): { deceasedBoolean?: boolean; deceasedDateTime?: string; active?: boolean } {
  if (record.patient_status === 'DE') {
    if (record.patient_status_date !== null) {
      return {
        deceasedBoolean: true,
        deceasedDateTime: record.patient_status_date,
        active: false,
      };
    }
    return { deceasedBoolean: true, active: false };
  }
  return {};
}

/**
 * Build FHIR Address from Oscar address fields.
 * Only returns an address if at least one field is present.
 */
function buildAddress(record: NormalizedDemographic): Address | undefined {
  const hasAddress = record.address !== null || record.city !== null || record.province !== null || record.postal !== null;

  if (!hasAddress) {
    return undefined;
  }

  const address: Address = {};

  if (record.address !== null) {
    address.line = [record.address];
  }
  if (record.city !== null) {
    address.city = record.city;
  }
  if (record.province !== null) {
    address.state = record.province;
  }
  if (record.postal !== null) {
    address.postalCode = record.postal;
  }
  address.country = 'CA';

  return address;
}

/**
 * Build FHIR ContactPoint (telecom) entries.
 * - phone -> system: phone, use: home
 * - phone2 -> system: phone, use: work
 * - email -> system: email
 */
function buildTelecom(record: NormalizedDemographic): ContactPoint[] {
  const telecom: ContactPoint[] = [];

  if (record.phone !== null) {
    telecom.push({
      system: 'phone',
      value: record.phone,
      use: 'home',
    });
  }

  if (record.phone2 !== null) {
    telecom.push({
      system: 'phone',
      value: record.phone2,
      use: 'work',
    });
  }

  if (record.email !== null) {
    telecom.push({
      system: 'email',
      value: record.email,
    });
  }

  return telecom;
}

/**
 * Build FHIR Patient.communication entries.
 * - spoken_lang -> communication[0]
 * - official_lang -> communication[1] with preferred: true
 */
function buildCommunication(
  record: NormalizedDemographic
): Array<{ language: CodeableConcept; preferred?: boolean }> {
  const communications: Array<{ language: CodeableConcept; preferred?: boolean }> = [];

  if (record.spoken_lang !== null) {
    communications.push({
      language: {
        text: record.spoken_lang,
      },
    });
  }

  if (record.official_lang !== null) {
    communications.push({
      language: {
        text: record.official_lang,
      },
      preferred: true,
    });
  }

  return communications;
}

/**
 * Build all FHIR extensions for Oscar-specific and unmappable fields.
 */
function buildExtensions(record: NormalizedDemographic): Extension[] {
  const extensions: Extension[] = [];

  // Gender identity extension for sex "T"
  if (record.sex === 'T') {
    const genderIdentityExt: Extension = {
      url: GENDER_IDENTITY_EXT_URL,
      valueCodeableConcept: {
        coding: [
          {
            system: 'http://hl7.org/fhir/gender-identity',
            code: 'non-binary',
            display: record.sexDesc ?? 'Non-binary',
          },
        ],
        text: record.sexDesc ?? undefined,
      },
    };
    extensions.push(genderIdentityExt);
  }

  // Oscar-specific extensions for unmappable fields
  if (record.citizenship !== null) {
    extensions.push({
      url: `${OSCAR_EXT_BASE}/citizenship`,
      valueString: record.citizenship,
    });
  }

  if (record.country_of_origin !== null) {
    extensions.push({
      url: `${OSCAR_EXT_BASE}/country-of-origin`,
      valueString: record.country_of_origin,
    });
  }

  if (record.sourceOfIncome !== null) {
    extensions.push({
      url: `${OSCAR_EXT_BASE}/source-of-income`,
      valueString: record.sourceOfIncome,
    });
  }

  if (record.children !== null) {
    extensions.push({
      url: `${OSCAR_EXT_BASE}/children`,
      valueString: record.children,
    });
  }

  if (record.previousAddress !== null) {
    extensions.push({
      url: `${OSCAR_EXT_BASE}/previous-address`,
      valueString: record.previousAddress,
    });
  }

  if (record.consentToUseEmailForCare !== null) {
    extensions.push({
      url: `${OSCAR_EXT_BASE}/consent-to-use-email-for-care`,
      valueBoolean: record.consentToUseEmailForCare === 1,
    });
  }

  if (record.consentToUseEmailForEOrder !== null) {
    extensions.push({
      url: `${OSCAR_EXT_BASE}/consent-to-use-email-for-eorder`,
      valueBoolean: record.consentToUseEmailForEOrder === 1,
    });
  }

  // Date joined
  if (record.date_joined !== null) {
    extensions.push({
      url: `${OSCAR_EXT_BASE}/date-joined`,
      valueDate: record.date_joined,
    });
  }

  // Roster data
  if (record.roster_status !== null) {
    extensions.push({
      url: `${OSCAR_EXT_BASE}/roster-status`,
      valueString: record.roster_status,
    });
  }

  if (record.roster_date !== null) {
    extensions.push({
      url: `${OSCAR_EXT_BASE}/roster-date`,
      valueDate: record.roster_date,
    });
  }

  if (record.roster_termination_date !== null) {
    extensions.push({
      url: `${OSCAR_EXT_BASE}/roster-termination-date`,
      valueDate: record.roster_termination_date,
    });
  }

  if (record.roster_termination_reason !== null) {
    extensions.push({
      url: `${OSCAR_EXT_BASE}/roster-termination-reason`,
      valueString: record.roster_termination_reason,
    });
  }

  // Health card validity dates
  if (record.eff_date !== null) {
    extensions.push({
      url: `${OSCAR_EXT_BASE}/eff-date`,
      valueDate: record.eff_date,
    });
  }

  if (record.end_date !== null) {
    extensions.push({
      url: `${OSCAR_EXT_BASE}/end-date`,
      valueDate: record.end_date,
    });
  }

  return extensions;
}
