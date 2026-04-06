// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import type {
  ImportReport,
  OscarDemographic,
  RejectedRecord,
  ValidationResult,
  WarnedRecord,
} from './types.js';

/**
 * Build the import summary report from validation results.
 */
export function buildReport(
  results: ReadonlyArray<{ record: OscarDemographic; validation: ValidationResult }>
): ImportReport {
  const warned: WarnedRecord[] = [];
  const rejected: RejectedRecord[] = [];
  let cleanCount = 0;

  for (const { record, validation } of results) {
    const recordId = `demographic_no:${record.demographic_no}`;

    switch (validation.tier) {
      case 'clean':
        cleanCount++;
        break;

      case 'warned':
        warned.push({
          record_id: recordId,
          reasons: validation.warnings.map((w) => w.reason),
          original_data: record,
        });
        break;

      case 'rejected':
        rejected.push({
          record_id: recordId,
          reasons: validation.rejectionReasons,
          original_data: record,
        });
        break;
    }
  }

  return {
    summary: {
      total: results.length,
      clean: cleanCount,
      warned: warned.length,
      rejected: rejected.length,
    },
    warned,
    rejected,
  };
}
