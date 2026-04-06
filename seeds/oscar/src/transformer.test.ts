// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import { transform } from './transformer.js';
import type { NormalizedDemographic } from './types.js';

/** Helper to create a minimal NormalizedDemographic with defaults. */
function makeNormalized(overrides: Partial<NormalizedDemographic> = {}): NormalizedDemographic {
  return {
    demographic_no: 1,
    hin: '1234567890',
    ver: null,
    hc_type: null,
    sin: null,
    first_name: 'TEST',
    last_name: 'PATIENT',
    title: null,
    pref_name: null,
    alias: null,
    sex: 'M',
    sexDesc: 'Male',
    year_of_birth: '1990',
    month_of_birth: '01',
    date_of_birth: '15',
    address: null,
    city: null,
    province: null,
    postal: null,
    phone: null,
    phone2: null,
    email: null,
    spoken_lang: null,
    official_lang: null,
    patient_status: 'AC',
    patient_status_date: null,
    date_joined: null,
    roster_status: null,
    roster_date: null,
    roster_termination_date: null,
    roster_termination_reason: null,
    eff_date: null,
    end_date: null,
    citizenship: null,
    country_of_origin: null,
    sourceOfIncome: null,
    children: null,
    previousAddress: null,
    consentToUseEmailForCare: null,
    consentToUseEmailForEOrder: null,
    ...overrides,
  };
}

describe('transformer', () => {
  test('produces a FHIR Patient resource with resourceType "Patient"', () => {
    const patient = transform(makeNormalized());
    expect(patient.resourceType).toBe('Patient');
  });

  describe('identifiers', () => {
    test('demographic_no is stored as a FHIR identifier with MR type', () => {
      const patient = transform(makeNormalized({ demographic_no: 25 }));

      const mrId = patient.identifier?.find(
        (id) => id.type?.coding?.[0]?.code === 'MR'
      );
      expect(mrId).toBeDefined();
      expect(mrId?.value).toBe('25');
      expect(mrId?.system).toBe('https://oscar-emr.com/fhir/NamingSystem/demographic-no');
    });

    test('hin + ver are stored as JHN (health card) identifier', () => {
      const patient = transform(makeNormalized({
        hin: '1234567890',
        ver: 'AB',
        hc_type: 'ON',
      }));

      const jhnId = patient.identifier?.find(
        (id) => id.type?.coding?.[0]?.code === 'JHN'
      );
      expect(jhnId).toBeDefined();
      expect(jhnId?.value).toBe('1234567890-AB');
      expect(jhnId?.system).toContain('ca-on-patient-hcn');
    });

    test('hin without ver stores hin only (no dash)', () => {
      const patient = transform(makeNormalized({
        hin: '6789012345',
        ver: null,
        hc_type: 'AB',
      }));

      const jhnId = patient.identifier?.find(
        (id) => id.type?.coding?.[0]?.code === 'JHN'
      );
      expect(jhnId).toBeDefined();
      expect(jhnId?.value).toBe('6789012345');
    });

    test('health card system URI is keyed by hc_type (lowercase)', () => {
      const patient = transform(makeNormalized({
        hin: '1234567890',
        ver: 'AB',
        hc_type: 'QC',
      }));

      const jhnId = patient.identifier?.find(
        (id) => id.type?.coding?.[0]?.code === 'JHN'
      );
      expect(jhnId?.system).toBe('https://fhir.infoway-inforoute.ca/NamingSystem/ca-qc-patient-hcn');
    });

    test('null hc_type produces generic health card system URI', () => {
      const patient = transform(makeNormalized({
        hin: '1234567890',
        hc_type: null,
      }));

      const jhnId = patient.identifier?.find(
        (id) => id.type?.coding?.[0]?.code === 'JHN'
      );
      expect(jhnId?.system).toBe('https://fhir.infoway-inforoute.ca/NamingSystem/ca-patient-hcn');
    });

    test('sin is stored as SB (Social Beneficiary) identifier', () => {
      const patient = transform(makeNormalized({
        sin: '123456789',
      }));

      const sbId = patient.identifier?.find(
        (id) => id.type?.coding?.[0]?.code === 'SB'
      );
      expect(sbId).toBeDefined();
      expect(sbId?.value).toBe('123456789');
    });

    test('null sin produces no SB identifier', () => {
      const patient = transform(makeNormalized({ sin: null }));

      const sbId = patient.identifier?.find(
        (id) => id.type?.coding?.[0]?.code === 'SB'
      );
      expect(sbId).toBeUndefined();
    });
  });

  describe('names', () => {
    test('official name uses first_name, last_name, and title', () => {
      const patient = transform(makeNormalized({
        first_name: 'RAJESH',
        last_name: 'SHARMA',
        title: 'Mr',
      }));

      const official = patient.name?.find((n) => n.use === 'official');
      expect(official).toBeDefined();
      expect(official?.family).toBe('SHARMA');
      expect(official?.given).toEqual(['RAJESH']);
      expect(official?.prefix).toEqual(['Mr']);
    });

    test('names preserve ALL CAPS from Oscar (no normalization)', () => {
      const patient = transform(makeNormalized({
        first_name: 'RAJESH',
        last_name: 'SHARMA',
      }));

      const official = patient.name?.find((n) => n.use === 'official');
      expect(official?.family).toBe('SHARMA');
      expect(official?.given).toEqual(['RAJESH']);
    });

    test('pref_name creates a nickname entry', () => {
      const patient = transform(makeNormalized({ pref_name: 'Raj' }));

      const nickname = patient.name?.find((n) => n.use === 'nickname');
      expect(nickname).toBeDefined();
      expect(nickname?.given).toEqual(['Raj']);
    });

    test('null pref_name produces no nickname entry', () => {
      const patient = transform(makeNormalized({ pref_name: null }));

      const nickname = patient.name?.find((n) => n.use === 'nickname');
      expect(nickname).toBeUndefined();
    });

    test('RODRIGUEZ (demographic_no:39) -- alias produces name entry with use "old"', () => {
      const patient = transform(makeNormalized({
        demographic_no: 39,
        alias: 'Lupita Rodriguez',
        first_name: 'MARIA GUADALUPE',
        last_name: 'RODRIGUEZ',
        pref_name: 'Lupita',
      }));

      const oldName = patient.name?.find((n) => n.use === 'old');
      expect(oldName).toBeDefined();
      expect(oldName?.text).toBe('Lupita Rodriguez');
    });

    test('null alias produces no old name entry', () => {
      const patient = transform(makeNormalized({ alias: null }));

      const oldName = patient.name?.find((n) => n.use === 'old');
      expect(oldName).toBeUndefined();
    });
  });

  describe('gender mapping', () => {
    test('sex "M" maps to gender "male"', () => {
      const patient = transform(makeNormalized({ sex: 'M' }));
      expect(patient.gender).toBe('male');
    });

    test('sex "F" maps to gender "female"', () => {
      const patient = transform(makeNormalized({ sex: 'F' }));
      expect(patient.gender).toBe('female');
    });

    test('sex "T" maps to gender "other"', () => {
      const patient = transform(makeNormalized({ sex: 'T', sexDesc: 'Non-binary' }));
      expect(patient.gender).toBe('other');
    });

    test('sex "T" produces patient-genderIdentity extension', () => {
      const patient = transform(makeNormalized({ sex: 'T', sexDesc: 'Non-binary' }));

      const genderIdExt = patient.extension?.find(
        (e) => e.url === 'http://hl7.org/fhir/StructureDefinition/patient-genderIdentity'
      );
      expect(genderIdExt).toBeDefined();
      expect(genderIdExt?.valueCodeableConcept?.coding?.[0]?.code).toBe('non-binary');
    });

    test('null sex maps to gender "unknown"', () => {
      const patient = transform(makeNormalized({ sex: null }));
      expect(patient.gender).toBe('unknown');
    });

    test('unexpected sex value maps to gender "unknown"', () => {
      const patient = transform(makeNormalized({ sex: 'X' }));
      expect(patient.gender).toBe('unknown');
    });

    test('DOE: sexDesc "unknown" with sex "M" -- sex field takes precedence for gender mapping', () => {
      const patient = transform(makeNormalized({
        demographic_no: 33,
        sex: 'M',
        sexDesc: 'unknown',
      }));
      expect(patient.gender).toBe('male');
    });
  });

  describe('birthDate', () => {
    test('full date (year + month + day) produces FHIR date YYYY-MM-DD', () => {
      const patient = transform(makeNormalized({
        year_of_birth: '1985',
        month_of_birth: '07',
        date_of_birth: '15',
      }));
      expect(patient.birthDate).toBe('1985-07-15');
    });

    test('PETROV (demographic_no:38) -- year only produces FHIR partial date "1975"', () => {
      const patient = transform(makeNormalized({
        demographic_no: 38,
        year_of_birth: '1975',
        month_of_birth: null,
        date_of_birth: null,
      }));
      expect(patient.birthDate).toBe('1975');
    });

    test('year + month, missing day produces FHIR partial date "YYYY-MM"', () => {
      const patient = transform(makeNormalized({
        year_of_birth: '1990',
        month_of_birth: '05',
        date_of_birth: null,
      }));
      expect(patient.birthDate).toBe('1990-05');
    });

    test('single-digit month is zero-padded', () => {
      const patient = transform(makeNormalized({
        year_of_birth: '1990',
        month_of_birth: '3',
        date_of_birth: '5',
      }));
      expect(patient.birthDate).toBe('1990-03-05');
    });

    test('null year_of_birth produces undefined birthDate', () => {
      const patient = transform(makeNormalized({
        year_of_birth: null,
        month_of_birth: null,
        date_of_birth: null,
      }));
      expect(patient.birthDate).toBeUndefined();
    });
  });

  describe('patient_status mapping', () => {
    test('AC maps to active: true', () => {
      const patient = transform(makeNormalized({ patient_status: 'AC' }));
      expect(patient.active).toBe(true);
    });

    test('PATEL (demographic_no:32) -- IN maps to active: false', () => {
      const patient = transform(makeNormalized({
        demographic_no: 32,
        patient_status: 'IN',
      }));
      expect(patient.active).toBe(false);
    });

    test('LEBLANC (demographic_no:36) -- DE sets deceasedBoolean: true and active: false', () => {
      const patient = transform(makeNormalized({
        demographic_no: 36,
        patient_status: 'DE',
        patient_status_date: '2025-12-01',
      }));
      expect(patient.deceasedBoolean).toBe(true);
      expect(patient.active).toBe(false);
    });

    test('DE with patient_status_date sets deceasedDateTime', () => {
      const patient = transform(makeNormalized({
        patient_status: 'DE',
        patient_status_date: '2025-12-01',
      }));
      expect(patient.deceasedDateTime).toBe('2025-12-01');
    });

    test('DE without patient_status_date still sets deceasedBoolean: true', () => {
      const patient = transform(makeNormalized({
        patient_status: 'DE',
        patient_status_date: null,
      }));
      expect(patient.deceasedBoolean).toBe(true);
      expect(patient.deceasedDateTime).toBeUndefined();
    });
  });

  describe('address', () => {
    test('address fields are mapped correctly', () => {
      const patient = transform(makeNormalized({
        address: '45 Maple Avenue',
        city: 'Toronto',
        province: 'ON',
        postal: 'M5V2T6',
      }));

      expect(patient.address).toHaveLength(1);
      expect(patient.address?.[0]?.line).toEqual(['45 Maple Avenue']);
      expect(patient.address?.[0]?.city).toBe('Toronto');
      expect(patient.address?.[0]?.state).toBe('ON');
      expect(patient.address?.[0]?.postalCode).toBe('M5V2T6');
      expect(patient.address?.[0]?.country).toBe('CA');
    });

    test('all null address fields produce no address entry', () => {
      const patient = transform(makeNormalized({
        address: null,
        city: null,
        province: null,
        postal: null,
      }));

      expect(patient.address).toBeUndefined();
    });
  });

  describe('telecom', () => {
    test('phone maps to telecom with system phone, use home', () => {
      const patient = transform(makeNormalized({ phone: '416-555-0101' }));

      const phoneTelecom = patient.telecom?.find(
        (t) => t.system === 'phone' && t.use === 'home'
      );
      expect(phoneTelecom).toBeDefined();
      expect(phoneTelecom?.value).toBe('416-555-0101');
    });

    test('phone2 maps to telecom with system phone, use work', () => {
      const patient = transform(makeNormalized({ phone2: '647-555-0102' }));

      const phone2Telecom = patient.telecom?.find(
        (t) => t.system === 'phone' && t.use === 'work'
      );
      expect(phone2Telecom).toBeDefined();
      expect(phone2Telecom?.value).toBe('647-555-0102');
    });

    test('email maps to telecom with system email', () => {
      const patient = transform(makeNormalized({ email: 'test@example.com' }));

      const emailTelecom = patient.telecom?.find((t) => t.system === 'email');
      expect(emailTelecom).toBeDefined();
      expect(emailTelecom?.value).toBe('test@example.com');
    });

    test('null phone, phone2, email produce no telecom', () => {
      const patient = transform(makeNormalized({
        phone: null,
        phone2: null,
        email: null,
      }));

      expect(patient.telecom).toBeUndefined();
    });
  });

  describe('communication', () => {
    test('spoken_lang and official_lang produce communication entries', () => {
      const patient = transform(makeNormalized({
        spoken_lang: 'Hindi',
        official_lang: 'English',
      }));

      expect(patient.communication).toHaveLength(2);
      expect(patient.communication?.[0]?.language?.text).toBe('Hindi');
      expect(patient.communication?.[1]?.language?.text).toBe('English');
      expect(patient.communication?.[1]?.preferred).toBe(true);
    });

    test('null spoken_lang and official_lang produce no communication', () => {
      const patient = transform(makeNormalized({
        spoken_lang: null,
        official_lang: null,
      }));

      expect(patient.communication).toBeUndefined();
    });
  });

  describe('extensions -- unmappable fields', () => {
    test('citizenship is stored as extension', () => {
      const patient = transform(makeNormalized({ citizenship: 'Canadian' }));

      const ext = patient.extension?.find(
        (e) => e.url === 'https://oscar-emr.com/fhir/StructureDefinition/citizenship'
      );
      expect(ext).toBeDefined();
      expect(ext?.valueString).toBe('Canadian');
    });

    test('country_of_origin is stored as extension', () => {
      const patient = transform(makeNormalized({ country_of_origin: 'IN' }));

      const ext = patient.extension?.find(
        (e) => e.url === 'https://oscar-emr.com/fhir/StructureDefinition/country-of-origin'
      );
      expect(ext).toBeDefined();
      expect(ext?.valueString).toBe('IN');
    });

    test('sourceOfIncome is stored as extension', () => {
      const patient = transform(makeNormalized({ sourceOfIncome: 'Employment' }));

      const ext = patient.extension?.find(
        (e) => e.url === 'https://oscar-emr.com/fhir/StructureDefinition/source-of-income'
      );
      expect(ext).toBeDefined();
      expect(ext?.valueString).toBe('Employment');
    });

    test('OKAFOR (demographic_no:43) -- children stored as extension', () => {
      const patient = transform(makeNormalized({
        demographic_no: 43,
        children: 'Emeka (2012), Adaeze (2015)',
      }));

      const ext = patient.extension?.find(
        (e) => e.url === 'https://oscar-emr.com/fhir/StructureDefinition/children'
      );
      expect(ext).toBeDefined();
      expect(ext?.valueString).toBe('Emeka (2012), Adaeze (2015)');
    });

    test('OKAFOR (demographic_no:43) -- previousAddress stored as extension', () => {
      const patient = transform(makeNormalized({
        demographic_no: 43,
        previousAddress: '22 Keele St, Toronto ON M6P2K1',
      }));

      const ext = patient.extension?.find(
        (e) => e.url === 'https://oscar-emr.com/fhir/StructureDefinition/previous-address'
      );
      expect(ext).toBeDefined();
      expect(ext?.valueString).toBe('22 Keele St, Toronto ON M6P2K1');
    });

    test('SMITH (demographic_no:40) -- consentToUseEmailForCare=1 stored as boolean extension (true)', () => {
      const patient = transform(makeNormalized({
        demographic_no: 40,
        consentToUseEmailForCare: 1,
      }));

      const ext = patient.extension?.find(
        (e) => e.url === 'https://oscar-emr.com/fhir/StructureDefinition/consent-to-use-email-for-care'
      );
      expect(ext).toBeDefined();
      expect(ext?.valueBoolean).toBe(true);
    });

    test('SMITH (demographic_no:40) -- consentToUseEmailForEOrder=1 stored as boolean extension (true)', () => {
      const patient = transform(makeNormalized({
        demographic_no: 40,
        consentToUseEmailForEOrder: 1,
      }));

      const ext = patient.extension?.find(
        (e) => e.url === 'https://oscar-emr.com/fhir/StructureDefinition/consent-to-use-email-for-eorder'
      );
      expect(ext).toBeDefined();
      expect(ext?.valueBoolean).toBe(true);
    });

    test('consent value 0 stored as boolean extension (false)', () => {
      const patient = transform(makeNormalized({
        consentToUseEmailForCare: 0,
      }));

      const ext = patient.extension?.find(
        (e) => e.url === 'https://oscar-emr.com/fhir/StructureDefinition/consent-to-use-email-for-care'
      );
      expect(ext).toBeDefined();
      expect(ext?.valueBoolean).toBe(false);
    });

    test('null extension fields produce no extensions for those fields', () => {
      const patient = transform(makeNormalized({
        citizenship: null,
        country_of_origin: null,
        sourceOfIncome: null,
        children: null,
        previousAddress: null,
        consentToUseEmailForCare: null,
        consentToUseEmailForEOrder: null,
      }));

      const oscarExtBase = 'https://oscar-emr.com/fhir/StructureDefinition';
      const extensionUrls = [
        `${oscarExtBase}/citizenship`,
        `${oscarExtBase}/country-of-origin`,
        `${oscarExtBase}/source-of-income`,
        `${oscarExtBase}/children`,
        `${oscarExtBase}/previous-address`,
        `${oscarExtBase}/consent-to-use-email-for-care`,
        `${oscarExtBase}/consent-to-use-email-for-eorder`,
      ];

      for (const url of extensionUrls) {
        const ext = patient.extension?.find((e) => e.url === url);
        expect(ext).toBeUndefined();
      }
    });
  });

  describe('extensions -- roster data', () => {
    test('PATEL (demographic_no:32) -- roster fields stored as extensions', () => {
      const patient = transform(makeNormalized({
        demographic_no: 32,
        roster_status: 'TE',
        roster_termination_date: '2024-06-01',
        roster_termination_reason: 'NR',
        patient_status: 'IN',
      }));

      const oscarExtBase = 'https://oscar-emr.com/fhir/StructureDefinition';

      const rosterStatusExt = patient.extension?.find((e) => e.url === `${oscarExtBase}/roster-status`);
      expect(rosterStatusExt).toBeDefined();
      expect(rosterStatusExt?.valueString).toBe('TE');

      const rosterTermDateExt = patient.extension?.find((e) => e.url === `${oscarExtBase}/roster-termination-date`);
      expect(rosterTermDateExt).toBeDefined();
      expect(rosterTermDateExt?.valueDate).toBe('2024-06-01');

      const rosterTermReasonExt = patient.extension?.find((e) => e.url === `${oscarExtBase}/roster-termination-reason`);
      expect(rosterTermReasonExt).toBeDefined();
      expect(rosterTermReasonExt?.valueString).toBe('NR');
    });

    test('date_joined stored as extension', () => {
      const patient = transform(makeNormalized({ date_joined: '2024-01-15' }));

      const ext = patient.extension?.find(
        (e) => e.url === 'https://oscar-emr.com/fhir/StructureDefinition/date-joined'
      );
      expect(ext).toBeDefined();
      expect(ext?.valueDate).toBe('2024-01-15');
    });
  });

  describe('MURPHY (demographic_no:42) -- empty strings treated as null, no leaks into FHIR', () => {
    test('MURPHY record with all empty strings normalized produces no empty string values in Patient', () => {
      // After normalization, MURPHY's empty strings are null.
      // This test verifies the transformer handles null fields correctly.
      const murphy = makeNormalized({
        demographic_no: 42,
        hin: '6677889900',
        sin: null,        // was ""
        ver: null,         // was ""
        city: null,        // was ""
        email: null,       // was ""
        phone: '905-555-1801',
        title: null,       // was ""
        phone2: null,      // was ""
        postal: null,      // was ""
        address: null,     // was ""
        hc_type: 'ON',
        sexDesc: 'Male',
        sex: 'M',
        first_name: 'CONNOR',
        last_name: 'MURPHY',
        pref_name: null,   // was ""
        citizenship: null, // was ""
        spoken_lang: null, // was ""
        official_lang: null, // was ""
        roster_status: null, // was ""
        country_of_origin: null, // was ""
        year_of_birth: '2003',
        month_of_birth: '06',
        date_of_birth: '12',
        patient_status: 'AC',
        patient_status_date: null,
        date_joined: null,
        roster_date: null,
        roster_termination_date: null,
        roster_termination_reason: null,
        eff_date: null,
        end_date: null,
        sourceOfIncome: null,
        children: null,
        previousAddress: null,
        consentToUseEmailForCare: null,
        consentToUseEmailForEOrder: null,
      });

      const patient = transform(murphy);

      // Verify no empty strings anywhere in the JSON
      const patientJson = JSON.stringify(patient);
      // Should not contain any "" values (empty strings)
      expect(patientJson).not.toContain('""');

      // Specific field checks
      expect(patient.address).toBeUndefined(); // all address fields null
      expect(patient.telecom).toHaveLength(1); // only phone, no phone2/email
      expect(patient.telecom?.[0]?.value).toBe('905-555-1801');
      expect(patient.communication).toBeUndefined(); // spoken_lang and official_lang null

      // No nickname since pref_name is null
      const nickname = patient.name?.find((n) => n.use === 'nickname');
      expect(nickname).toBeUndefined();
    });
  });
});
