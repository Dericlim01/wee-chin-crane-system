import assert from 'node:assert/strict';
import { test } from 'node:test';
import { userInput, role } from '../backend/src/app/modules/admin/admin.schemas.js';
import { createInput, updateInput } from '../backend/src/app/modules/vehicles/vehicles.schemas.js';
import {
  documentTypeCode,
  overviewInput,
} from '../backend/src/app/modules/documents/documents.schemas.js';
import { part } from '../backend/src/app/modules/maintenance/maintenance.schemas.js';
import { staffQuery } from '../backend/src/app/modules/staff/staff.schemas.js';
import { fieldCasing, recordCasing } from '../frontend/src/shared/forms/field-casing.js';
import { readDocumentQuery } from '../frontend/src/modules/documents/document-list-query.js';
import { documentPath, parseRoute } from '../frontend/src/app/routes.js';

test('account input normalizes username and role without changing names or passwords', () => {
  const input = userInput.parse({
    username: ' Mixed.User ',
    role: ' CLERK ',
    displayName: 'Mixed Name',
    password: 'Password-Case-Kept-123',
  });
  assert.equal(input.username, 'mixed.user');
  assert.equal(input.role, 'clerk');
  assert.equal(input.displayName, 'Mixed Name');
  assert.equal(input.password, 'Password-Case-Kept-123');
  assert.equal(staffQuery.parse({ role: ' SUPERVISOR ' }).role, 'supervisor');
  assert(!role.safeParse('unknown').success);
  assert(!userInput.safeParse({ ...input, username: 'bad username' }).success);
});

test('vehicle and part brands and registrations normalize before length and required validation', () => {
  const input = createInput.parse({
    registrationNumber: ' wc 1234 ',
    type: 'crane',
    brand: ' taDano ',
    model: 'Mixed Model',
    operationalStatus: 'available',
  });
  assert.equal(input.registrationNumber, 'WC 1234');
  assert.equal(input.brand, 'TADANO');
  assert.equal(input.model, 'Mixed Model');
  assert.equal(
    updateInput.parse({
      ...input,
      assetCode: 'kept',
      registrationNumber: 'xyZ9',
      brand: 'kato',
      version: 1,
    }).brand,
    'KATO',
  );
  assert.equal(
    part.parse({ name: 'Mixed Part', brand: ' bosch ', quantity: 1, unit: 'piece' }).brand,
    'BOSCH',
  );
  assert(!createInput.safeParse({ ...input, registrationNumber: ' ' }).success);
  assert(!createInput.safeParse({ ...input, brand: 'ß'.repeat(60) }).success);
});

test('document type filters and links accept mixed case and use uppercase codes', () => {
  assert.equal(documentTypeCode.parse(' road_tax '), 'ROAD_TAX');
  assert.equal(overviewInput.parse({ typeCode: 'pMa' }).typeCode, 'PMA');
  assert.equal(readDocumentQuery('?typeCode=road_tax').typeCode, 'ROAD_TAX');
  assert.equal(documentPath('vehicle-id', 'pMa'), '/documents/vehicle-id/PMA');
  assert.equal(parseRoute('/documents/vehicle-id/road_tax').documentType, 'ROAD_TAX');
  assert(!documentTypeCode.safeParse('bad/type').success);
});

test('forms and historical snapshots use canonical casing while preserving names and free text', () => {
  assert.equal(fieldCasing('registrationNumber', 'abC123'), 'ABC123');
  assert.equal(fieldCasing('username', 'Mixed.User'), 'mixed.user');
  assert.deepEqual(
    recordCasing({
      username: 'ADMIN',
      role: 'Admin',
      displayName: 'Mixed Name',
      name: 'Vehicle type name',
      password: 'CaseMustStay',
      notes: 'Mixed Notes',
      typeName: 'Crane',
      vehicles: [
        { identity: { registrationNumber: 'wc123', brand: 'Kato', model: 'Mixed Model' } },
      ],
      changes: { brand: { before: 'kato', after: 'Tadano' } },
    }),
    {
      username: 'admin',
      role: 'admin',
      displayName: 'Mixed Name',
      name: 'Vehicle type name',
      password: 'CaseMustStay',
      notes: 'Mixed Notes',
      typeName: 'Crane',
      vehicles: [
        { identity: { registrationNumber: 'WC123', brand: 'KATO', model: 'Mixed Model' } },
      ],
      changes: { brand: { before: 'KATO', after: 'TADANO' } },
    },
  );
});
