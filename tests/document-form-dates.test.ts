import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  formatDocumentDate,
  parseDocumentDate,
  validDocumentDate,
} from '../frontend/src/modules/documents/document-form-dates.js';

test('document fields display day/month/year while saving ISO calendar dates', () => {
  assert.equal(formatDocumentDate('2026-11-21'), '21/11/2026');
  assert.equal(parseDocumentDate('21/11/2026'), '2026-11-21');
  assert.equal(parseDocumentDate(' 01/02/2027 '), '2027-02-01');
});

test('document date parsing rejects impossible dates and alternate formats', () => {
  for (const value of [
    '',
    '2026-11-21',
    '11/21/2026',
    '1/2/2026',
    '31/04/2026',
    '29/02/2026',
    '00/01/2026',
    '01/13/2026',
    '01/01/0000',
  ])
    assert.equal(parseDocumentDate(value), null, value);
  assert.equal(parseDocumentDate('29/02/2028'), '2028-02-29');
});

test('document date limits preserve literal calendar days without time conversion', () => {
  for (const date of ['0001-01-01', '2000-02-29', '2026-12-31', '9999-12-31']) {
    assert(validDocumentDate(date));
    assert.equal(parseDocumentDate(formatDocumentDate(date)), date);
  }
  for (const date of [
    '0000-01-01',
    '10000-01-01',
    '1900-02-29',
    '2026-02-30',
    '2026-01-01T00:00:00Z',
  ]) {
    assert(!validDocumentDate(date));
    assert.equal(formatDocumentDate(date), '');
  }
});
