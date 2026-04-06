// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import { validate } from './validator.js';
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

describe('validator', () => {
  describe('rejection criteria', () => {
    test('rejects records with missing hin (null)', () => {
      const record = makeNormalized({ hin: null, demographic_no: 31 });
      const result = validate(record);

      expect(result.tier).toBe('rejected');
      expect(result.rejectionReasons).toContain('Missing hin (health insurance number)');
    });

    test('AL-RASHID (demographic_no:31) is rejected for missing hin', () => {
      const record = makeNormalized({
        demographic_no: 31,
        hin: null,
        first_name: 'FATIMA',
        last_name: 'AL-RASHID',
      });
      const result = validate(record);

      expect(result.tier).toBe('rejected');
      expect(result.rejectionReasons.length).toBeGreaterThan(0);
    });

    test('DOE (demographic_no:33) is rejected for missing hin', () => {
      const record = makeNormalized({
        demographic_no: 33,
        hin: null,
        first_name: 'JOHN',
        last_name: 'DOE',
      });
      const result = validate(record);

      expect(result.tier).toBe('rejected');
      expect(result.rejectionReasons.length).toBeGreaterThan(0);
    });
  });

  describe('clean records', () => {
    test('record with valid hin and complete date and no extension fields is clean', () => {
      const record = makeNormalized({
        hin: '1234567890',
        year_of_birth: '1985',
        month_of_birth: '07',
        date_of_birth: '15',
        hc_type: 'ON',
        province: 'ON',
      });
      const result = validate(record);

      expect(result.tier).toBe('clean');
      expect(result.warnings).toHaveLength(0);
      expect(result.rejectionReasons).toHaveLength(0);
    });

    test('sex "T" (transgender) is clean -- not a warning', () => {
      const record = makeNormalized({ sex: 'T', sexDesc: 'Non-binary' });
      const result = validate(record);

      // sex=T itself does not produce a warning; it is a clean mapping
      expect(result.tier).toBe('clean');
    });

    test('patient_status "DE" (deceased) is clean', () => {
      const record = makeNormalized({ patient_status: 'DE' });
      const result = validate(record);

      expect(result.tier).toBe('clean');
    });

    test('patient_status "IN" (inactive) is clean', () => {
      const record = makeNormalized({ patient_status: 'IN' });
      const result = validate(record);

      expect(result.tier).toBe('clean');
    });

    test('ALL CAPS names are clean (no warning)', () => {
      const record = makeNormalized({
        first_name: 'RAJESH',
        last_name: 'SHARMA',
      });
      const result = validate(record);

      expect(result.tier).toBe('clean');
    });
  });

  describe('warning criteria -- partial date of birth', () => {
    test('PETROV (demographic_no:38) -- year only, missing month and day produces warning', () => {
      const record = makeNormalized({
        demographic_no: 38,
        hin: '2233445566',
        year_of_birth: '1975',
        month_of_birth: null,
        date_of_birth: null,
      });
      const result = validate(record);

      expect(result.tier).toBe('warned');
      const birthDateWarnings = result.warnings.filter((w) => w.field === 'birthDate');
      expect(birthDateWarnings.length).toBeGreaterThan(0);
      expect(birthDateWarnings[0].reason).toContain('Partial date');
    });

    test('year + month but missing day produces warning', () => {
      const record = makeNormalized({
        year_of_birth: '1990',
        month_of_birth: '05',
        date_of_birth: null,
      });
      const result = validate(record);

      expect(result.tier).toBe('warned');
      const birthDateWarnings = result.warnings.filter((w) => w.field === 'birthDate');
      expect(birthDateWarnings.length).toBeGreaterThan(0);
    });

    test('full date (year + month + day) produces no partial date warning', () => {
      const record = makeNormalized({
        year_of_birth: '1985',
        month_of_birth: '07',
        date_of_birth: '15',
      });
      const result = validate(record);

      const birthDateWarnings = result.warnings.filter((w) => w.field === 'birthDate');
      expect(birthDateWarnings).toHaveLength(0);
    });
  });

  describe('warning criteria -- hc_type/province mismatch', () => {
    test('BLACKFOOT (demographic_no:30) -- hc_type=AB, province=ON produces warning', () => {
      const record = makeNormalized({
        demographic_no: 30,
        hin: '6789012345',
        hc_type: 'AB',
        province: 'ON',
      });
      const result = validate(record);

      expect(result.tier).toBe('warned');
      const mismatchWarnings = result.warnings.filter((w) => w.field === 'hc_type');
      expect(mismatchWarnings.length).toBeGreaterThan(0);
      expect(mismatchWarnings[0].reason).toContain('AB');
      expect(mismatchWarnings[0].reason).toContain('ON');
    });

    test('matching hc_type and province produces no mismatch warning', () => {
      const record = makeNormalized({
        hc_type: 'ON',
        province: 'ON',
      });
      const result = validate(record);

      const mismatchWarnings = result.warnings.filter((w) => w.field === 'hc_type');
      expect(mismatchWarnings).toHaveLength(0);
    });

    test('null hc_type produces no mismatch warning', () => {
      const record = makeNormalized({
        hc_type: null,
        province: 'ON',
      });
      const result = validate(record);

      const mismatchWarnings = result.warnings.filter((w) => w.field === 'hc_type');
      expect(mismatchWarnings).toHaveLength(0);
    });
  });

  describe('warning criteria -- extension fields', () => {
    test('citizenship produces extension warning', () => {
      const record = makeNormalized({ citizenship: 'Canadian' });
      const result = validate(record);

      expect(result.tier).toBe('warned');
      expect(result.warnings.some((w) => w.field === 'citizenship')).toBe(true);
    });

    test('country_of_origin produces extension warning', () => {
      const record = makeNormalized({ country_of_origin: 'IN' });
      const result = validate(record);

      expect(result.warnings.some((w) => w.field === 'country_of_origin')).toBe(true);
    });

    test('sourceOfIncome produces extension warning', () => {
      const record = makeNormalized({ sourceOfIncome: 'Employment' });
      const result = validate(record);

      expect(result.warnings.some((w) => w.field === 'sourceOfIncome')).toBe(true);
    });

    test('OKAFOR children field produces extension warning', () => {
      const record = makeNormalized({ children: 'Emeka (2012), Adaeze (2015)' });
      const result = validate(record);

      expect(result.warnings.some((w) => w.field === 'children')).toBe(true);
    });

    test('OKAFOR previousAddress field produces extension warning', () => {
      const record = makeNormalized({ previousAddress: '22 Keele St, Toronto ON M6P2K1' });
      const result = validate(record);

      expect(result.warnings.some((w) => w.field === 'previousAddress')).toBe(true);
    });

    test('SMITH consentToUseEmailForCare=1 produces extension warning', () => {
      const record = makeNormalized({ consentToUseEmailForCare: 1 });
      const result = validate(record);

      expect(result.warnings.some((w) => w.field === 'consentToUseEmailForCare')).toBe(true);
    });

    test('SMITH consentToUseEmailForEOrder=1 produces extension warning', () => {
      const record = makeNormalized({ consentToUseEmailForEOrder: 1 });
      const result = validate(record);

      expect(result.warnings.some((w) => w.field === 'consentToUseEmailForEOrder')).toBe(true);
    });

    test('null extension fields produce no warnings', () => {
      const record = makeNormalized({
        citizenship: null,
        country_of_origin: null,
        sourceOfIncome: null,
        children: null,
        previousAddress: null,
        consentToUseEmailForCare: null,
        consentToUseEmailForEOrder: null,
      });
      const result = validate(record);

      const extensionFields = ['citizenship', 'country_of_origin', 'sourceOfIncome', 'children', 'previousAddress', 'consentToUseEmailForCare', 'consentToUseEmailForEOrder'];
      for (const field of extensionFields) {
        expect(result.warnings.some((w) => w.field === field)).toBe(false);
      }
    });
  });

  describe('rejected records have no warnings', () => {
    test('rejected record returns empty warnings array', () => {
      const record = makeNormalized({
        hin: null,
        citizenship: 'Canadian',  // would normally produce a warning
      });
      const result = validate(record);

      expect(result.tier).toBe('rejected');
      expect(result.warnings).toHaveLength(0);
    });
  });
});
