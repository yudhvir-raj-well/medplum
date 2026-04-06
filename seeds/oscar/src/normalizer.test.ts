// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import { normalize } from './normalizer.js';
import type { OscarDemographic } from './types.js';

/** Helper to create a minimal OscarDemographic with defaults. */
function makeDemographic(overrides: Partial<OscarDemographic> = {}): OscarDemographic {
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

describe('normalizer', () => {
  describe('empty string to null conversion', () => {
    test('converts empty string fields to null', () => {
      const record = makeDemographic({
        hin: '',
        ver: '',
        city: '',
        email: '',
        postal: '',
        address: '',
        pref_name: '',
        spoken_lang: '',
        official_lang: '',
        citizenship: '',
        country_of_origin: '',
        roster_status: '',
      });

      const result = normalize(record);

      expect(result.hin).toBeNull();
      expect(result.ver).toBeNull();
      expect(result.city).toBeNull();
      expect(result.email).toBeNull();
      expect(result.postal).toBeNull();
      expect(result.address).toBeNull();
      expect(result.pref_name).toBeNull();
      expect(result.spoken_lang).toBeNull();
      expect(result.official_lang).toBeNull();
      expect(result.citizenship).toBeNull();
      expect(result.country_of_origin).toBeNull();
      expect(result.roster_status).toBeNull();
    });

    test('preserves non-empty string values unchanged', () => {
      const record = makeDemographic({
        hin: '1234567890',
        first_name: 'RAJESH',
        last_name: 'SHARMA',
        city: 'Toronto',
      });

      const result = normalize(record);

      expect(result.hin).toBe('1234567890');
      expect(result.first_name).toBe('RAJESH');
      expect(result.last_name).toBe('SHARMA');
      expect(result.city).toBe('Toronto');
    });

    test('preserves null values as null', () => {
      const record = makeDemographic({
        hin: null,
        email: null,
        children: null,
      });

      const result = normalize(record);

      expect(result.hin).toBeNull();
      expect(result.email).toBeNull();
      expect(result.children).toBeNull();
    });

    test('preserves numeric fields unchanged (consentToUseEmailForCare is not a string)', () => {
      const record = makeDemographic({
        consentToUseEmailForCare: 1,
        consentToUseEmailForEOrder: 0,
      });

      const result = normalize(record);

      expect(result.consentToUseEmailForCare).toBe(1);
      expect(result.consentToUseEmailForEOrder).toBe(0);
    });

    test('preserves demographic_no as a number', () => {
      const record = makeDemographic({ demographic_no: 42 });
      const result = normalize(record);
      expect(result.demographic_no).toBe(42);
    });
  });

  describe('MURPHY record (demographic_no:42) -- all empty-string fields', () => {
    test('all empty-string fields are converted to null for MURPHY', () => {
      const murphy = makeDemographic({
        demographic_no: 42,
        hin: '6677889900',
        sin: '',
        ver: '',
        city: '',
        email: '',
        phone: '905-555-1801',
        title: '',
        phone2: '',
        postal: '',
        address: '',
        hc_type: 'ON',
        sexDesc: 'Male',
        sex: 'M',
        first_name: 'CONNOR',
        last_name: 'MURPHY',
        pref_name: '',
        citizenship: '',
        spoken_lang: '',
        official_lang: '',
        roster_status: '',
        country_of_origin: '',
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

      const result = normalize(murphy);

      // All empty strings should be null
      expect(result.sin).toBeNull();
      expect(result.ver).toBeNull();
      expect(result.city).toBeNull();
      expect(result.email).toBeNull();
      expect(result.title).toBeNull();
      expect(result.phone2).toBeNull();
      expect(result.postal).toBeNull();
      expect(result.address).toBeNull();
      expect(result.pref_name).toBeNull();
      expect(result.citizenship).toBeNull();
      expect(result.spoken_lang).toBeNull();
      expect(result.official_lang).toBeNull();
      expect(result.roster_status).toBeNull();
      expect(result.country_of_origin).toBeNull();

      // Non-empty fields should remain
      expect(result.hin).toBe('6677889900');
      expect(result.first_name).toBe('CONNOR');
      expect(result.last_name).toBe('MURPHY');
      expect(result.phone).toBe('905-555-1801');
      expect(result.hc_type).toBe('ON');
    });
  });
});
