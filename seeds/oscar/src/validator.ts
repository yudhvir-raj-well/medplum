// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import type { NormalizedDemographic, ProcessingWarning, ValidationResult } from './types.js';

/**
 * Validate a normalized Oscar demographic record.
 * Returns a ValidationResult indicating whether the record is clean, warned, or rejected.
 *
 * Rejection criteria:
 *   - Missing hin (health insurance number)
 *
 * Warning criteria:
 *   - Partial date of birth (missing month and/or day)
 *   - hc_type / province mismatch
 *   - Fields stored as extensions (citizenship, country_of_origin, sourceOfIncome,
 *     children, previousAddress, consentToUseEmailForCare, consentToUseEmailForEOrder)
 */
export function validate(record: NormalizedDemographic): ValidationResult {
  const rejectionReasons: string[] = [];
  const warnings: ProcessingWarning[] = [];

  // Rejection check: missing hin
  if (record.hin === null) {
    rejectionReasons.push('Missing hin (health insurance number)');
  }

  // If rejected, return immediately -- no point gathering warnings
  if (rejectionReasons.length > 0) {
    return { tier: 'rejected', warnings: [], rejectionReasons };
  }

  // Warning: partial date of birth
  checkPartialBirthDate(record, warnings);

  // Warning: hc_type / province mismatch
  checkHcTypeProvinceMismatch(record, warnings);

  // Warning: fields stored as extensions
  checkExtensionFields(record, warnings);

  const tier = warnings.length > 0 ? 'warned' : 'clean';
  return { tier, warnings, rejectionReasons: [] };
}

function checkPartialBirthDate(record: NormalizedDemographic, warnings: ProcessingWarning[]): void {
  const hasYear = record.year_of_birth !== null;
  const hasMonth = record.month_of_birth !== null;
  const hasDay = record.date_of_birth !== null;

  if (hasYear && !hasMonth && !hasDay) {
    warnings.push({
      field: 'birthDate',
      reason: 'Partial date of birth: missing month and day',
    });
  } else if (hasYear && hasMonth && !hasDay) {
    warnings.push({
      field: 'birthDate',
      reason: 'Partial date of birth: missing day',
    });
  } else if (hasYear && !hasMonth && hasDay) {
    warnings.push({
      field: 'birthDate',
      reason: 'Partial date of birth: missing month',
    });
  }
}

function checkHcTypeProvinceMismatch(record: NormalizedDemographic, warnings: ProcessingWarning[]): void {
  if (record.hc_type !== null && record.province !== null && record.hc_type !== record.province) {
    warnings.push({
      field: 'hc_type',
      reason: `Health card type (${record.hc_type}) does not match province (${record.province})`,
    });
  }
}

function checkExtensionFields(record: NormalizedDemographic, warnings: ProcessingWarning[]): void {
  if (record.citizenship !== null) {
    warnings.push({
      field: 'citizenship',
      reason: 'No standard FHIR field -- stored as extension',
    });
  }
  if (record.country_of_origin !== null) {
    warnings.push({
      field: 'country_of_origin',
      reason: 'No standard FHIR field -- stored as extension',
    });
  }
  if (record.sourceOfIncome !== null) {
    warnings.push({
      field: 'sourceOfIncome',
      reason: 'No standard FHIR field -- stored as extension',
    });
  }
  if (record.children !== null) {
    warnings.push({
      field: 'children',
      reason: 'No standard FHIR field -- stored as extension',
    });
  }
  if (record.previousAddress !== null) {
    warnings.push({
      field: 'previousAddress',
      reason: 'No standard FHIR field -- stored as extension',
    });
  }
  if (record.consentToUseEmailForCare !== null) {
    warnings.push({
      field: 'consentToUseEmailForCare',
      reason: 'No standard FHIR field -- stored as extension',
    });
  }
  if (record.consentToUseEmailForEOrder !== null) {
    warnings.push({
      field: 'consentToUseEmailForEOrder',
      reason: 'No standard FHIR field -- stored as extension',
    });
  }
}
