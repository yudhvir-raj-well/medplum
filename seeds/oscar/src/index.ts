// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import { ClientStorage, MedplumClient, MemoryStorage } from '@medplum/core';
import { resolve } from 'node:path';
import { loadDemographics } from './loader.js';
import { normalize } from './normalizer.js';
import { buildReport } from './reporter.js';
import { transform } from './transformer.js';
import type { ImportReport, OscarDemographic, ValidationResult } from './types.js';
import { uploadPatient } from './uploader.js';
import { validate } from './validator.js';

/**
 * Oscar EMR Demographic to FHIR Patient import pipeline.
 *
 * Pipeline stages:
 *   1. Load -- Read JSON file containing Oscar demographic records
 *   2. Normalize -- Convert empty strings to null (clean tier)
 *   3. Validate -- Check for rejection criteria and accumulate warnings
 *   4. Transform -- Map valid records to FHIR Patient resources
 *   5. Upload -- Upsert Patient resources to Medplum via FHIR API
 *   6. Report -- Generate JSON summary with counts and details
 */
async function main(): Promise<void> {
  // Determine input file path
  const inputFile = process.argv[2] ?? resolve(import.meta.dirname, '..', 'demographic.json');
  const baseUrl = process.env['MEDPLUM_BASE_URL'] ?? 'http://localhost:8103/';

  console.log(`Oscar EMR Demographic to FHIR Patient Importer`);
  console.log(`Input file: ${inputFile}`);
  console.log(`Medplum server: ${baseUrl}`);
  console.log('');

  // Stage 1: Load
  console.log('Stage 1: Loading demographic records...');
  const records = loadDemographics(inputFile);
  console.log(`  Loaded ${records.length} record(s)`);

  // Stage 2 & 3: Normalize and Validate
  console.log('Stage 2-3: Normalizing and validating...');
  const validationResults: Array<{ record: OscarDemographic; validation: ValidationResult }> = [];
  const validRecords: Array<{ record: OscarDemographic; validation: ValidationResult }> = [];

  for (const record of records) {
    const normalized = normalize(record);
    const validation = validate(normalized);
    validationResults.push({ record, validation });

    if (validation.tier !== 'rejected') {
      validRecords.push({ record, validation });
    } else {
      console.log(`  REJECTED demographic_no:${record.demographic_no} -- ${validation.rejectionReasons.join(', ')}`);
    }
  }

  console.log(`  Valid: ${validRecords.length}, Rejected: ${records.length - validRecords.length}`);

  // Stage 4: Transform
  console.log('Stage 4: Transforming to FHIR Patient resources...');
  const patients = validRecords.map(({ record }) => {
    const normalized = normalize(record);
    return transform(normalized);
  });
  console.log(`  Transformed ${patients.length} Patient resource(s)`);

  // Stage 5: Upload
  console.log('Stage 5: Uploading to Medplum...');
  const storage = new ClientStorage(new MemoryStorage());
  const client = new MedplumClient({ baseUrl, storage });

  // Authenticate using client credentials (preferred) or email/password via direct API call
  const clientId = process.env['MEDPLUM_CLIENT_ID'];
  const clientSecret = process.env['MEDPLUM_CLIENT_SECRET'];

  if (clientId && clientSecret) {
    await client.startClientLogin(clientId, clientSecret);
  } else {
    // Use email/password login via direct API calls (avoids PKCE/sessionStorage)
    const email = process.env['MEDPLUM_ADMIN_EMAIL'] ?? 'admin@example.com';
    const password = process.env['MEDPLUM_ADMIN_PASSWORD'] ?? 'medplum_admin';
    console.log(`  Authenticating as ${email}...`);

    // Generate PKCE code verifier and challenge for Node.js
    const { randomBytes, createHash } = await import('node:crypto');
    const codeVerifier = randomBytes(64).toString('base64url').slice(0, 128);
    const codeChallenge = createHash('sha256').update(codeVerifier).digest('base64url');

    const loginResponse = await fetch(`${baseUrl}auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        password,
        scope: 'openid',
        codeChallengeMethod: 'S256',
        codeChallenge,
      }),
    });
    if (!loginResponse.ok) {
      throw new Error(`Login failed: ${loginResponse.status} ${await loginResponse.text()}`);
    }
    const loginResult = (await loginResponse.json()) as { code?: string };

    if (loginResult.code) {
      const tokenResponse = await fetch(`${baseUrl}oauth2/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code: loginResult.code,
          code_verifier: codeVerifier,
        }),
      });
      if (!tokenResponse.ok) {
        throw new Error(`Token exchange failed: ${tokenResponse.status} ${await tokenResponse.text()}`);
      }
      const tokenResult = (await tokenResponse.json()) as { access_token: string };
      client.setAccessToken(tokenResult.access_token);
    }
  }

  let uploadedCount = 0;
  let uploadErrors = 0;

  for (const patient of patients) {
    try {
      const result = await uploadPatient(client, patient);
      uploadedCount++;
      const demoNo = patient.identifier?.find(
        (id) => id.system === 'https://oscar-emr.com/fhir/NamingSystem/demographic-no'
      )?.value;
      console.log(`  Upserted demographic_no:${demoNo} -> Patient/${result.id}`);
    } catch (err) {
      uploadErrors++;
      const demoNo = patient.identifier?.find(
        (id) => id.system === 'https://oscar-emr.com/fhir/NamingSystem/demographic-no'
      )?.value;
      const message = err instanceof Error ? err.message : String(err);
      console.error(`  FAILED demographic_no:${demoNo}: ${message}`);
    }
  }

  console.log(`  Uploaded: ${uploadedCount}, Errors: ${uploadErrors}`);

  // Stage 6: Report
  console.log('Stage 6: Generating import report...');
  const report: ImportReport = buildReport(validationResults);

  console.log('');
  console.log('=== Import Summary ===');
  console.log(JSON.stringify(report, null, 2));

  // Exit with error code if there were upload errors
  if (uploadErrors > 0) {
    process.exit(1);
  }
}

main().catch((err: unknown) => {
  console.error('Fatal error:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
