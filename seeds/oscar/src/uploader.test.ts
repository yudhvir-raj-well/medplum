// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import type { Patient } from '@medplum/fhirtypes';
import { uploadPatient } from './uploader.js';

describe('uploader', () => {
  function makePatient(demographicNo: string): Patient {
    return {
      resourceType: 'Patient',
      identifier: [
        {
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
          value: demographicNo,
        },
      ],
      name: [{ use: 'official', family: 'TEST', given: ['PATIENT'] }],
    };
  }

  function makeMockClient() {
    const upsertResource = jest.fn().mockResolvedValue({
      resourceType: 'Patient',
      id: 'server-assigned-id',
    });
    return { upsertResource } as any;
  }

  test('calls upsertResource with correct conditional identifier query', async () => {
    const client = makeMockClient();
    const patient = makePatient('25');

    await uploadPatient(client, patient);

    expect(client.upsertResource).toHaveBeenCalledTimes(1);
    expect(client.upsertResource).toHaveBeenCalledWith(
      patient,
      { identifier: 'https://oscar-emr.com/fhir/NamingSystem/demographic-no|25' }
    );
  });

  test('returns the upserted Patient from the server', async () => {
    const client = makeMockClient();
    client.upsertResource.mockResolvedValue({
      resourceType: 'Patient',
      id: 'test-id-123',
    });

    const result = await uploadPatient(client, makePatient('25'));

    expect(result.resourceType).toBe('Patient');
    expect(result.id).toBe('test-id-123');
  });

  test('throws if Patient is missing demographic_no identifier', async () => {
    const client = makeMockClient();
    const patient: Patient = {
      resourceType: 'Patient',
      identifier: [],
    };

    await expect(uploadPatient(client, patient)).rejects.toThrow('demographic_no');
  });

  test('throws if Patient has no identifier array at all', async () => {
    const client = makeMockClient();
    const patient: Patient = {
      resourceType: 'Patient',
    };

    await expect(uploadPatient(client, patient)).rejects.toThrow();
  });

  test('idempotent upsert: same patient uploaded twice calls upsertResource twice', async () => {
    const client = makeMockClient();
    const patient = makePatient('25');

    await uploadPatient(client, patient);
    await uploadPatient(client, patient);

    expect(client.upsertResource).toHaveBeenCalledTimes(2);
  });
});
