// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import { buildReport } from './reporter.js';
import type { OscarDemographic, ValidationResult } from './types.js';

/** Helper to create a minimal OscarDemographic. */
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

describe('reporter', () => {
  test('empty input produces report with all zero counts', () => {
    const report = buildReport([]);

    expect(report.summary.total).toBe(0);
    expect(report.summary.clean).toBe(0);
    expect(report.summary.warned).toBe(0);
    expect(report.summary.rejected).toBe(0);
    expect(report.warned).toHaveLength(0);
    expect(report.rejected).toHaveLength(0);
  });

  test('all clean records produce correct summary', () => {
    const results = [
      {
        record: makeDemographic({ demographic_no: 1 }),
        validation: { tier: 'clean', warnings: [], rejectionReasons: [] } as ValidationResult,
      },
      {
        record: makeDemographic({ demographic_no: 2 }),
        validation: { tier: 'clean', warnings: [], rejectionReasons: [] } as ValidationResult,
      },
    ];

    const report = buildReport(results);

    expect(report.summary.total).toBe(2);
    expect(report.summary.clean).toBe(2);
    expect(report.summary.warned).toBe(0);
    expect(report.summary.rejected).toBe(0);
  });

  test('rejected records appear in report with original data', () => {
    const alRashid = makeDemographic({
      demographic_no: 31,
      hin: null,
      first_name: 'FATIMA',
      last_name: 'AL-RASHID',
    });
    const doe = makeDemographic({
      demographic_no: 33,
      hin: null,
      first_name: 'JOHN',
      last_name: 'DOE',
    });

    const results = [
      {
        record: alRashid,
        validation: {
          tier: 'rejected',
          warnings: [],
          rejectionReasons: ['Missing hin (health insurance number)'],
        } as ValidationResult,
      },
      {
        record: doe,
        validation: {
          tier: 'rejected',
          warnings: [],
          rejectionReasons: ['Missing hin (health insurance number)'],
        } as ValidationResult,
      },
    ];

    const report = buildReport(results);

    expect(report.summary.rejected).toBe(2);
    expect(report.rejected).toHaveLength(2);

    const alRashidRejected = report.rejected.find((r) => r.record_id === 'demographic_no:31');
    expect(alRashidRejected).toBeDefined();
    expect(alRashidRejected?.reasons).toContain('Missing hin (health insurance number)');
    expect(alRashidRejected?.original_data).toEqual(alRashid);

    const doeRejected = report.rejected.find((r) => r.record_id === 'demographic_no:33');
    expect(doeRejected).toBeDefined();
    expect(doeRejected?.original_data).toEqual(doe);
  });

  test('warned records appear in report with reasons and original data', () => {
    const petrov = makeDemographic({ demographic_no: 38 });

    const results = [
      {
        record: petrov,
        validation: {
          tier: 'warned',
          warnings: [
            { field: 'birthDate', reason: 'Partial date of birth: missing month and day' },
          ],
          rejectionReasons: [],
        } as ValidationResult,
      },
    ];

    const report = buildReport(results);

    expect(report.summary.warned).toBe(1);
    expect(report.warned).toHaveLength(1);
    expect(report.warned[0].record_id).toBe('demographic_no:38');
    expect(report.warned[0].reasons).toContain('Partial date of birth: missing month and day');
    expect(report.warned[0].original_data).toEqual(petrov);
  });

  test('mixed results produce correct counts', () => {
    const clean1 = makeDemographic({ demographic_no: 25 });
    const clean2 = makeDemographic({ demographic_no: 26 });
    const warned1 = makeDemographic({ demographic_no: 30 });
    const rejected1 = makeDemographic({ demographic_no: 31, hin: null });
    const rejected2 = makeDemographic({ demographic_no: 33, hin: null });

    const results = [
      { record: clean1, validation: { tier: 'clean', warnings: [], rejectionReasons: [] } as ValidationResult },
      { record: clean2, validation: { tier: 'clean', warnings: [], rejectionReasons: [] } as ValidationResult },
      {
        record: warned1,
        validation: {
          tier: 'warned',
          warnings: [{ field: 'hc_type', reason: 'hc_type mismatch' }],
          rejectionReasons: [],
        } as ValidationResult,
      },
      {
        record: rejected1,
        validation: { tier: 'rejected', warnings: [], rejectionReasons: ['Missing hin'] } as ValidationResult,
      },
      {
        record: rejected2,
        validation: { tier: 'rejected', warnings: [], rejectionReasons: ['Missing hin'] } as ValidationResult,
      },
    ];

    const report = buildReport(results);

    expect(report.summary.total).toBe(5);
    expect(report.summary.clean).toBe(2);
    expect(report.summary.warned).toBe(1);
    expect(report.summary.rejected).toBe(2);
  });

  test('report follows the expected JSON structure from the ticket', () => {
    const results = [
      {
        record: makeDemographic({ demographic_no: 25 }),
        validation: { tier: 'clean', warnings: [], rejectionReasons: [] } as ValidationResult,
      },
      {
        record: makeDemographic({ demographic_no: 38 }),
        validation: {
          tier: 'warned',
          warnings: [{ field: 'birthDate', reason: 'Partial date of birth: missing month and day' }],
          rejectionReasons: [],
        } as ValidationResult,
      },
      {
        record: makeDemographic({ demographic_no: 31, hin: null }),
        validation: {
          tier: 'rejected',
          warnings: [],
          rejectionReasons: ['Missing hin (health insurance number)'],
        } as ValidationResult,
      },
    ];

    const report = buildReport(results);

    // Verify structure matches ticket format
    expect(report).toHaveProperty('summary');
    expect(report).toHaveProperty('warned');
    expect(report).toHaveProperty('rejected');
    expect(report.summary).toHaveProperty('total');
    expect(report.summary).toHaveProperty('clean');
    expect(report.summary).toHaveProperty('warned');
    expect(report.summary).toHaveProperty('rejected');

    // Each warned/rejected entry has record_id, reasons, original_data
    for (const w of report.warned) {
      expect(w).toHaveProperty('record_id');
      expect(w).toHaveProperty('reasons');
      expect(w).toHaveProperty('original_data');
    }
    for (const r of report.rejected) {
      expect(r).toHaveProperty('record_id');
      expect(r).toHaveProperty('reasons');
      expect(r).toHaveProperty('original_data');
    }
  });

  test('record_id format is "demographic_no:<number>"', () => {
    const results = [
      {
        record: makeDemographic({ demographic_no: 42 }),
        validation: {
          tier: 'warned',
          warnings: [{ field: 'test', reason: 'test reason' }],
          rejectionReasons: [],
        } as ValidationResult,
      },
    ];

    const report = buildReport(results);
    expect(report.warned[0].record_id).toBe('demographic_no:42');
  });
});
