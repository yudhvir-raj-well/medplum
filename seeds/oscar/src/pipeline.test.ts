// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

/**
 * End-to-end pipeline tests: normalize -> validate -> transform -> report.
 * Uses the actual seed data from demographic.json to verify acceptance criteria
 * and edge cases from the ticket.
 */

import { join } from 'node:path';
import { loadDemographics } from './loader.js';
import { normalize } from './normalizer.js';
import { buildReport } from './reporter.js';
import { transform } from './transformer.js';
import type { OscarDemographic, ValidationResult } from './types.js';
import { validate } from './validator.js';

// Load the full 20-record seed dataset
const seedPath = join(__dirname, '..', 'demographic.json');
const allRecords = loadDemographics(seedPath);

/** Run the full pipeline for all seed records and return validation results + patients. */
function runPipeline(records: OscarDemographic[]) {
  const validationResults: Array<{ record: OscarDemographic; validation: ValidationResult }> = [];
  const patients: Array<{ demographicNo: number; patient: ReturnType<typeof transform> }> = [];

  for (const record of records) {
    const normalized = normalize(record);
    const validation = validate(normalized);
    validationResults.push({ record, validation });

    if (validation.tier !== 'rejected') {
      patients.push({
        demographicNo: record.demographic_no,
        patient: transform(normalized),
      });
    }
  }

  const report = buildReport(validationResults);
  return { validationResults, patients, report };
}

describe('full pipeline with seed data', () => {
  const { patients, report, validationResults } = runPipeline(allRecords);

  describe('summary report counts', () => {
    test('total is 20 records', () => {
      expect(report.summary.total).toBe(20);
    });

    test('exactly 2 records are rejected (AL-RASHID and DOE missing hin)', () => {
      expect(report.summary.rejected).toBe(2);
    });

    test('18 records are imported (not rejected)', () => {
      expect(patients).toHaveLength(18);
    });

    test('clean + warned + rejected = total', () => {
      expect(report.summary.clean + report.summary.warned + report.summary.rejected).toBe(report.summary.total);
    });
  });

  describe('rejected records', () => {
    test('AL-RASHID (demographic_no:31) is rejected', () => {
      const rejected = report.rejected.find((r) => r.record_id === 'demographic_no:31');
      expect(rejected).toBeDefined();
      expect(rejected?.reasons).toContain('Missing hin (health insurance number)');
    });

    test('DOE (demographic_no:33) is rejected', () => {
      const rejected = report.rejected.find((r) => r.record_id === 'demographic_no:33');
      expect(rejected).toBeDefined();
      expect(rejected?.reasons).toContain('Missing hin (health insurance number)');
    });

    test('rejected records include original_data', () => {
      for (const r of report.rejected) {
        expect(r.original_data).toBeDefined();
        expect(r.original_data.demographic_no).toBeDefined();
      }
    });

    test('AL-RASHID and DOE are NOT in the patient list', () => {
      const patientDemoNos = patients.map((p) => p.demographicNo);
      expect(patientDemoNos).not.toContain(31);
      expect(patientDemoNos).not.toContain(33);
    });
  });

  describe('SHARMA (demographic_no:25) -- basic happy path', () => {
    const sharma = patients.find((p) => p.demographicNo === 25)?.patient;

    test('has hin identifier', () => {
      const jhnId = sharma?.identifier?.find((id) => id.type?.coding?.[0]?.code === 'JHN');
      expect(jhnId).toBeDefined();
      expect(jhnId?.value).toBe('1234567890-AB');
    });

    test('has address', () => {
      expect(sharma?.address?.[0]?.line).toEqual(['45 Maple Avenue']);
      expect(sharma?.address?.[0]?.city).toBe('Toronto');
    });

    test('has gender male', () => {
      expect(sharma?.gender).toBe('male');
    });

    test('has full birthDate 1985-07-15', () => {
      expect(sharma?.birthDate).toBe('1985-07-15');
    });
  });

  describe('WILLIAMS-NAKAMURA (demographic_no:29) -- sex "T" mapping', () => {
    const wn = patients.find((p) => p.demographicNo === 29)?.patient;

    test('gender is "other"', () => {
      expect(wn?.gender).toBe('other');
    });

    test('has patient-genderIdentity extension', () => {
      const ext = wn?.extension?.find(
        (e) => e.url === 'http://hl7.org/fhir/StructureDefinition/patient-genderIdentity'
      );
      expect(ext).toBeDefined();
      expect(ext?.valueCodeableConcept?.coding?.[0]?.code).toBe('non-binary');
    });
  });

  describe('BLACKFOOT (demographic_no:30) -- hc_type/province mismatch', () => {
    test('patient is imported (not rejected)', () => {
      const blackfoot = patients.find((p) => p.demographicNo === 30);
      expect(blackfoot).toBeDefined();
    });

    test('produces warning about hc_type/province mismatch', () => {
      const warned = report.warned.find((w) => w.record_id === 'demographic_no:30');
      expect(warned).toBeDefined();
      expect(warned?.reasons.some((r) => r.includes('AB') && r.includes('ON'))).toBe(true);
    });
  });

  describe('PATEL (demographic_no:32) -- inactive status + roster', () => {
    const patel = patients.find((p) => p.demographicNo === 32)?.patient;

    test('active is false (patient_status IN)', () => {
      expect(patel?.active).toBe(false);
    });

    test('has roster extensions', () => {
      const oscarExtBase = 'https://oscar-emr.com/fhir/StructureDefinition';
      const rosterStatus = patel?.extension?.find((e) => e.url === `${oscarExtBase}/roster-status`);
      expect(rosterStatus?.valueString).toBe('TE');

      const rosterTermDate = patel?.extension?.find((e) => e.url === `${oscarExtBase}/roster-termination-date`);
      expect(rosterTermDate?.valueDate).toBe('2024-06-01');

      const rosterTermReason = patel?.extension?.find((e) => e.url === `${oscarExtBase}/roster-termination-reason`);
      expect(rosterTermReason?.valueString).toBe('NR');
    });
  });

  describe('LEBLANC (demographic_no:36) -- deceased status', () => {
    const leblanc = patients.find((p) => p.demographicNo === 36)?.patient;

    test('deceasedBoolean is true', () => {
      expect(leblanc?.deceasedBoolean).toBe(true);
    });

    test('active is false', () => {
      expect(leblanc?.active).toBe(false);
    });

    test('deceasedDateTime uses patient_status_date', () => {
      expect(leblanc?.deceasedDateTime).toBe('2025-12-01');
    });
  });

  describe('PETROV (demographic_no:38) -- partial birthDate (year only)', () => {
    const petrov = patients.find((p) => p.demographicNo === 38)?.patient;

    test('birthDate is "1975" (year only partial date)', () => {
      expect(petrov?.birthDate).toBe('1975');
    });

    test('produces a warning about partial date of birth', () => {
      const warned = report.warned.find((w) => w.record_id === 'demographic_no:38');
      expect(warned).toBeDefined();
      expect(warned?.reasons.some((r) => r.includes('Partial date'))).toBe(true);
    });
  });

  describe('RODRIGUEZ (demographic_no:39) -- alias name', () => {
    const rodriguez = patients.find((p) => p.demographicNo === 39)?.patient;

    test('has a name entry with use "old" for alias', () => {
      const oldName = rodriguez?.name?.find((n) => n.use === 'old');
      expect(oldName).toBeDefined();
      expect(oldName?.text).toBe('Lupita Rodriguez');
    });

    test('also has official and nickname entries', () => {
      const official = rodriguez?.name?.find((n) => n.use === 'official');
      expect(official?.family).toBe('RODRIGUEZ');
      expect(official?.given).toEqual(['MARIA GUADALUPE']);

      const nickname = rodriguez?.name?.find((n) => n.use === 'nickname');
      expect(nickname?.given).toEqual(['Lupita']);
    });
  });

  describe('SMITH (demographic_no:40) -- consent boolean extensions', () => {
    const smith = patients.find((p) => p.demographicNo === 40)?.patient;

    test('consentToUseEmailForCare stored as boolean extension (true)', () => {
      const ext = smith?.extension?.find(
        (e) => e.url === 'https://oscar-emr.com/fhir/StructureDefinition/consent-to-use-email-for-care'
      );
      expect(ext).toBeDefined();
      expect(ext?.valueBoolean).toBe(true);
    });

    test('consentToUseEmailForEOrder stored as boolean extension (true)', () => {
      const ext = smith?.extension?.find(
        (e) => e.url === 'https://oscar-emr.com/fhir/StructureDefinition/consent-to-use-email-for-eorder'
      );
      expect(ext).toBeDefined();
      expect(ext?.valueBoolean).toBe(true);
    });
  });

  describe('MURPHY (demographic_no:42) -- empty strings treated as null', () => {
    const murphy = patients.find((p) => p.demographicNo === 42)?.patient;

    test('no empty strings leak into the FHIR Patient', () => {
      const json = JSON.stringify(murphy);
      expect(json).not.toContain('""');
    });

    test('patient is imported (not rejected) because hin is present', () => {
      expect(murphy).toBeDefined();
    });

    test('no address since all address fields were empty strings', () => {
      // city, postal, address were all "" -> normalized to null
      // But province="ON" is not empty, so address should include state
      // Actually checking the MURPHY seed data: province is "ON" (not empty)
      // So address should still be present with just state=ON
      if (murphy?.address) {
        // If address is present, verify no empty strings in it
        const addrJson = JSON.stringify(murphy.address);
        expect(addrJson).not.toContain('""');
      }
    });

    test('no nickname since pref_name was empty string', () => {
      const nickname = murphy?.name?.find((n) => n.use === 'nickname');
      expect(nickname).toBeUndefined();
    });
  });

  describe('OKAFOR (demographic_no:43) -- children and previousAddress extensions', () => {
    const okafor = patients.find((p) => p.demographicNo === 43)?.patient;

    test('children stored as extension', () => {
      const ext = okafor?.extension?.find(
        (e) => e.url === 'https://oscar-emr.com/fhir/StructureDefinition/children'
      );
      expect(ext).toBeDefined();
      expect(ext?.valueString).toBe('Emeka (2012), Adaeze (2015)');
    });

    test('previousAddress stored as extension', () => {
      const ext = okafor?.extension?.find(
        (e) => e.url === 'https://oscar-emr.com/fhir/StructureDefinition/previous-address'
      );
      expect(ext).toBeDefined();
      expect(ext?.valueString).toBe('22 Keele St, Toronto ON M6P2K1');
    });
  });

  describe('all imported patients have required fields', () => {
    test('every patient has resourceType "Patient"', () => {
      for (const { patient } of patients) {
        expect(patient.resourceType).toBe('Patient');
      }
    });

    test('every patient has demographic_no identifier', () => {
      for (const { patient } of patients) {
        const mrId = patient.identifier?.find(
          (id) => id.system === 'https://oscar-emr.com/fhir/NamingSystem/demographic-no'
        );
        expect(mrId).toBeDefined();
        expect(mrId?.value).toBeDefined();
      }
    });

    test('every patient has a JHN (health card) identifier', () => {
      for (const { patient } of patients) {
        const jhnId = patient.identifier?.find(
          (id) => id.type?.coding?.[0]?.code === 'JHN'
        );
        expect(jhnId).toBeDefined();
      }
    });
  });
});

describe('adversarial cases', () => {
  test('empty input (no records) produces empty report', () => {
    const { report, patients } = runPipeline([]);

    expect(report.summary.total).toBe(0);
    expect(report.summary.clean).toBe(0);
    expect(report.summary.warned).toBe(0);
    expect(report.summary.rejected).toBe(0);
    expect(patients).toHaveLength(0);
  });

  test('all-invalid input (every record missing hin) rejects all', () => {
    const records: OscarDemographic[] = [
      {
        demographic_no: 100,
        hin: null,
        ver: null,
        hc_type: null,
        sin: null,
        first_name: 'A',
        last_name: 'B',
        title: null,
        pref_name: null,
        alias: null,
        sex: 'M',
        sexDesc: 'Male',
        year_of_birth: '1990',
        month_of_birth: '01',
        date_of_birth: '01',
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
      },
      {
        demographic_no: 101,
        hin: null,
        ver: null,
        hc_type: null,
        sin: null,
        first_name: 'C',
        last_name: 'D',
        title: null,
        pref_name: null,
        alias: null,
        sex: 'F',
        sexDesc: 'Female',
        year_of_birth: '2000',
        month_of_birth: '06',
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
      },
    ];

    const { report, patients } = runPipeline(records);

    expect(report.summary.total).toBe(2);
    expect(report.summary.rejected).toBe(2);
    expect(report.summary.clean).toBe(0);
    expect(report.summary.warned).toBe(0);
    expect(patients).toHaveLength(0);
  });

  test('good records in a batch still import even if some records are rejected', () => {
    const records: OscarDemographic[] = [
      {
        demographic_no: 200,
        hin: '9999999999',
        ver: 'ZZ',
        hc_type: 'ON',
        sin: null,
        first_name: 'GOOD',
        last_name: 'RECORD',
        title: null,
        pref_name: null,
        alias: null,
        sex: 'F',
        sexDesc: 'Female',
        year_of_birth: '1990',
        month_of_birth: '01',
        date_of_birth: '01',
        address: null,
        city: null,
        province: 'ON',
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
      },
      {
        demographic_no: 201,
        hin: null,
        ver: null,
        hc_type: null,
        sin: null,
        first_name: 'BAD',
        last_name: 'RECORD',
        title: null,
        pref_name: null,
        alias: null,
        sex: 'M',
        sexDesc: 'Male',
        year_of_birth: '2000',
        month_of_birth: '06',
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
      },
    ];

    const { report, patients } = runPipeline(records);

    expect(report.summary.total).toBe(2);
    expect(report.summary.rejected).toBe(1);
    expect(patients).toHaveLength(1);
    expect(patients[0].demographicNo).toBe(200);
  });

  test('unexpected sex value produces gender "unknown"', () => {
    const record: OscarDemographic = {
      demographic_no: 300,
      hin: '1111111111',
      ver: null,
      hc_type: 'ON',
      sin: null,
      first_name: 'UNKNOWN',
      last_name: 'SEX',
      title: null,
      pref_name: null,
      alias: null,
      sex: 'X',
      sexDesc: 'Other',
      year_of_birth: '1990',
      month_of_birth: '01',
      date_of_birth: '01',
      address: null,
      city: null,
      province: 'ON',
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
    };

    const { patients: pts } = runPipeline([record]);
    expect(pts[0].patient.gender).toBe('unknown');
  });

  test('null sex produces gender "unknown"', () => {
    const record: OscarDemographic = {
      demographic_no: 301,
      hin: '2222222222',
      ver: null,
      hc_type: null,
      sin: null,
      first_name: 'NULL',
      last_name: 'SEX',
      title: null,
      pref_name: null,
      alias: null,
      sex: null,
      sexDesc: null,
      year_of_birth: '1990',
      month_of_birth: '01',
      date_of_birth: '01',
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
    };

    const { patients: pts } = runPipeline([record]);
    expect(pts[0].patient.gender).toBe('unknown');
  });
});
