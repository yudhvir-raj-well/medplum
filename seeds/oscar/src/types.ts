// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

/**
 * Raw Oscar EMR demographic record as exported from the database.
 * All string fields may be null or empty string.
 */
export interface OscarDemographic {
  readonly demographic_no: number;
  readonly hin: string | null;
  readonly ver: string | null;
  readonly hc_type: string | null;
  readonly sin: string | null;
  readonly first_name: string | null;
  readonly last_name: string | null;
  readonly title: string | null;
  readonly pref_name: string | null;
  readonly alias: string | null;
  readonly sex: string | null;
  readonly sexDesc: string | null;
  readonly year_of_birth: string | null;
  readonly month_of_birth: string | null;
  readonly date_of_birth: string | null;
  readonly address: string | null;
  readonly city: string | null;
  readonly province: string | null;
  readonly postal: string | null;
  readonly phone: string | null;
  readonly phone2: string | null;
  readonly email: string | null;
  readonly spoken_lang: string | null;
  readonly official_lang: string | null;
  readonly patient_status: string | null;
  readonly patient_status_date: string | null;
  readonly date_joined: string | null;
  readonly roster_status: string | null;
  readonly roster_date: string | null;
  readonly roster_termination_date: string | null;
  readonly roster_termination_reason: string | null;
  readonly eff_date: string | null;
  readonly end_date: string | null;
  readonly citizenship: string | null;
  readonly country_of_origin: string | null;
  readonly sourceOfIncome: string | null;
  readonly children: string | null;
  readonly previousAddress: string | null;
  readonly consentToUseEmailForCare: number | null;
  readonly consentToUseEmailForEOrder: number | null;
}

/**
 * Oscar demographic record after normalization (empty strings converted to null).
 */
export interface NormalizedDemographic {
  readonly demographic_no: number;
  readonly hin: string | null;
  readonly ver: string | null;
  readonly hc_type: string | null;
  readonly sin: string | null;
  readonly first_name: string | null;
  readonly last_name: string | null;
  readonly title: string | null;
  readonly pref_name: string | null;
  readonly alias: string | null;
  readonly sex: string | null;
  readonly sexDesc: string | null;
  readonly year_of_birth: string | null;
  readonly month_of_birth: string | null;
  readonly date_of_birth: string | null;
  readonly address: string | null;
  readonly city: string | null;
  readonly province: string | null;
  readonly postal: string | null;
  readonly phone: string | null;
  readonly phone2: string | null;
  readonly email: string | null;
  readonly spoken_lang: string | null;
  readonly official_lang: string | null;
  readonly patient_status: string | null;
  readonly patient_status_date: string | null;
  readonly date_joined: string | null;
  readonly roster_status: string | null;
  readonly roster_date: string | null;
  readonly roster_termination_date: string | null;
  readonly roster_termination_reason: string | null;
  readonly eff_date: string | null;
  readonly end_date: string | null;
  readonly citizenship: string | null;
  readonly country_of_origin: string | null;
  readonly sourceOfIncome: string | null;
  readonly children: string | null;
  readonly previousAddress: string | null;
  readonly consentToUseEmailForCare: number | null;
  readonly consentToUseEmailForEOrder: number | null;
}

/** Tier classification for a processed record */
export type RecordTier = 'clean' | 'warned' | 'rejected';

/** A warning accumulated during processing */
export interface ProcessingWarning {
  readonly field: string;
  readonly reason: string;
}

/** Result of validating a single record */
export interface ValidationResult {
  readonly tier: RecordTier;
  readonly warnings: readonly ProcessingWarning[];
  readonly rejectionReasons: readonly string[];
}

/** A warned record entry in the import report */
export interface WarnedRecord {
  readonly record_id: string;
  readonly reasons: readonly string[];
  readonly original_data: OscarDemographic;
}

/** A rejected record entry in the import report */
export interface RejectedRecord {
  readonly record_id: string;
  readonly reasons: readonly string[];
  readonly original_data: OscarDemographic;
}

/** Summary counts for the import run */
export interface ImportSummary {
  readonly total: number;
  readonly clean: number;
  readonly warned: number;
  readonly rejected: number;
}

/** Full import report */
export interface ImportReport {
  readonly summary: ImportSummary;
  readonly warned: readonly WarnedRecord[];
  readonly rejected: readonly RejectedRecord[];
}
