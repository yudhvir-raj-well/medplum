// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import { writeFileSync, unlinkSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { loadDemographics } from './loader.js';

describe('loader', () => {
  let tempDir: string;

  beforeAll(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'oscar-test-'));
  });

  test('accepts an array of demographic records', () => {
    const data = [
      { demographic_no: 1, hin: '111', first_name: 'A', last_name: 'B' },
      { demographic_no: 2, hin: '222', first_name: 'C', last_name: 'D' },
    ];
    const filePath = join(tempDir, 'array.json');
    writeFileSync(filePath, JSON.stringify(data));

    const records = loadDemographics(filePath);
    expect(Array.isArray(records)).toBe(true);
    expect(records).toHaveLength(2);
    expect(records[0].demographic_no).toBe(1);
    expect(records[1].demographic_no).toBe(2);

    unlinkSync(filePath);
  });

  test('accepts a single demographic object and wraps it in an array', () => {
    const data = { demographic_no: 1, hin: '111', first_name: 'A', last_name: 'B' };
    const filePath = join(tempDir, 'single.json');
    writeFileSync(filePath, JSON.stringify(data));

    const records = loadDemographics(filePath);
    expect(Array.isArray(records)).toBe(true);
    expect(records).toHaveLength(1);
    expect(records[0].demographic_no).toBe(1);

    unlinkSync(filePath);
  });

  test('loads the actual demographic.json seed file', () => {
    const filePath = join(__dirname, '..', 'demographic.json');
    const records = loadDemographics(filePath);

    expect(Array.isArray(records)).toBe(true);
    expect(records.length).toBe(20);
  });

  test('throws on non-existent file', () => {
    expect(() => loadDemographics('/nonexistent/path/file.json')).toThrow();
  });

  test('throws on invalid JSON', () => {
    const filePath = join(tempDir, 'invalid.json');
    writeFileSync(filePath, 'not valid json{{{');

    expect(() => loadDemographics(filePath)).toThrow();

    unlinkSync(filePath);
  });

  test('empty array returns empty array', () => {
    const filePath = join(tempDir, 'empty-array.json');
    writeFileSync(filePath, '[]');

    const records = loadDemographics(filePath);
    expect(records).toHaveLength(0);

    unlinkSync(filePath);
  });
});
