// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import type { MedplumClient } from '@medplum/core';
import type { Patient } from '@medplum/fhirtypes';

/**
 * Upload a FHIR Patient resource to Medplum using conditional upsert.
 * Uses the demographic_no identifier to achieve idempotent imports:
 * if a Patient with the same demographic_no already exists, it is updated;
 * otherwise, a new Patient is created.
 *
 * @param client - An authenticated MedplumClient instance
 * @param patient - The FHIR Patient resource to upsert
 * @returns The upserted Patient resource (with server-assigned id)
 */
export async function uploadPatient(client: MedplumClient, patient: Patient): Promise<Patient> {
  // Find the demographic_no identifier value for the conditional upsert query
  const demographicNoIdentifier = patient.identifier?.find(
    (id) => id.system === 'https://oscar-emr.com/fhir/NamingSystem/demographic-no'
  );

  if (!demographicNoIdentifier?.value) {
    throw new Error('Patient is missing demographic_no identifier -- cannot upsert');
  }

  const result = await client.upsertResource(patient, {
    identifier: `https://oscar-emr.com/fhir/NamingSystem/demographic-no|${demographicNoIdentifier.value}`,
  });

  return result;
}
