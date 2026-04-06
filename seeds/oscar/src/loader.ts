// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import { readFileSync } from 'node:fs';
import type { OscarDemographic } from './types.js';

/**
 * Load Oscar demographic records from a JSON file.
 * Accepts both a single object and an array of objects.
 *
 * @param filePath - Path to the JSON file containing Oscar demographic data
 * @returns An array of OscarDemographic records
 */
export function loadDemographics(filePath: string): OscarDemographic[] {
  const raw = readFileSync(filePath, 'utf-8');
  const parsed: unknown = JSON.parse(raw);

  if (Array.isArray(parsed)) {
    return parsed as OscarDemographic[];
  }

  // Single object -- wrap in array
  return [parsed as OscarDemographic];
}
