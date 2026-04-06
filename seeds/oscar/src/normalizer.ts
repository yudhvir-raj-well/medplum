// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import type { NormalizedDemographic, OscarDemographic } from './types.js';

/**
 * Normalize an Oscar demographic record by converting empty strings to null.
 * This is a silent (clean tier) normalization -- no warnings are generated.
 */
export function normalize(record: OscarDemographic): NormalizedDemographic {
  return {
    demographic_no: record.demographic_no,
    hin: emptyToNull(record.hin),
    ver: emptyToNull(record.ver),
    hc_type: emptyToNull(record.hc_type),
    sin: emptyToNull(record.sin),
    first_name: emptyToNull(record.first_name),
    last_name: emptyToNull(record.last_name),
    title: emptyToNull(record.title),
    pref_name: emptyToNull(record.pref_name),
    alias: emptyToNull(record.alias),
    sex: emptyToNull(record.sex),
    sexDesc: emptyToNull(record.sexDesc),
    year_of_birth: emptyToNull(record.year_of_birth),
    month_of_birth: emptyToNull(record.month_of_birth),
    date_of_birth: emptyToNull(record.date_of_birth),
    address: emptyToNull(record.address),
    city: emptyToNull(record.city),
    province: emptyToNull(record.province),
    postal: emptyToNull(record.postal),
    phone: emptyToNull(record.phone),
    phone2: emptyToNull(record.phone2),
    email: emptyToNull(record.email),
    spoken_lang: emptyToNull(record.spoken_lang),
    official_lang: emptyToNull(record.official_lang),
    patient_status: emptyToNull(record.patient_status),
    patient_status_date: emptyToNull(record.patient_status_date),
    date_joined: emptyToNull(record.date_joined),
    roster_status: emptyToNull(record.roster_status),
    roster_date: emptyToNull(record.roster_date),
    roster_termination_date: emptyToNull(record.roster_termination_date),
    roster_termination_reason: emptyToNull(record.roster_termination_reason),
    eff_date: emptyToNull(record.eff_date),
    end_date: emptyToNull(record.end_date),
    citizenship: emptyToNull(record.citizenship),
    country_of_origin: emptyToNull(record.country_of_origin),
    sourceOfIncome: emptyToNull(record.sourceOfIncome),
    children: emptyToNull(record.children),
    previousAddress: emptyToNull(record.previousAddress),
    consentToUseEmailForCare: record.consentToUseEmailForCare,
    consentToUseEmailForEOrder: record.consentToUseEmailForEOrder,
  };
}

/**
 * Convert empty string to null. Non-string values pass through unchanged.
 */
function emptyToNull(value: string | null): string | null {
  if (value === '') {
    return null;
  }
  return value;
}
