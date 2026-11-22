import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  historyActionLabel,
  historyChanges,
  historyHasNoChanges,
  historyValue,
} from '../frontend/src/modules/jobs/job-history.js';

test('unchanged saves are distinguished from actual edits and unavailable historical details', () => {
  assert(historyHasNoChanges({ changes: {}, version: 4 }));
  assert.equal(historyActionLabel('job.edited', { changes: {} }), 'Job saved (no changes)');
  assert(!historyHasNoChanges({ version: 4 }));
  assert(!historyHasNoChanges(undefined));
  assert(!historyHasNoChanges({ changes: null }));
  assert(!historyHasNoChanges({ changes: [] }));
  assert.equal(historyActionLabel('job.edited', { version: 4 }), 'Job details edited');
  assert.equal(
    historyActionLabel('job.edited', { changes: { title: { before: 'Old', after: 'New' } } }),
    'Job details edited',
  );
  assert.equal(historyActionLabel('job.created', { changes: {} }), 'Job created');
});

test('job history translates audit dates into readable before/after values in Malaysia time', () => {
  assert.deepEqual(
    historyChanges({
      changes: {
        plannedEnd: { before: '2026-11-24T09:00:00.000Z', after: '2026-11-25T09:00:00.000Z' },
        plannedStart: { before: null, after: '2026-11-22T16:30:00.000Z' },
      },
      version: 6,
    }),
    [
      {
        field: 'plannedEnd',
        label: 'End date & time',
        before: '24/11/2026 17:00',
        after: '25/11/2026 17:00',
      },
      {
        field: 'plannedStart',
        label: 'Start date & time',
        before: 'Not planned',
        after: '23/11/2026 00:30',
      },
    ],
  );
});

test('historical assignments show saved names and registrations without exposing internal identifiers', () => {
  const workers = [
    { id: 'internal-worker-id', identity: { code: 'HIDDEN-WORKER-CODE', displayName: 'Ali Tan' } },
  ];
  const vehicles = [
    {
      id: 'internal-vehicle-id',
      identity: { assetCode: 'HIDDEN-ASSET', registrationNumber: 'WC 100' },
    },
  ];
  assert.equal(historyValue('workers', workers), 'Ali Tan');
  assert.equal(historyValue('vehicles', vehicles), 'WC 100');
  assert.equal(historyValue('vehicles', []), 'None assigned');
  const period = historyValue('assignmentPeriods', [
    {
      start: '2026-11-23T00:00:00Z',
      end: '2026-11-30T09:00:00Z',
      workers,
      vehicles,
      reason: 'Crane replacement',
    },
  ]);
  assert.match(period, /23\/11\/2026 08:00 → 30\/11\/2026 17:00/);
  assert.match(period, /Workers: Ali Tan\nVehicles: WC 100\nReason: Crane replacement/);
  assert.doesNotMatch(period, /internal-|HIDDEN-/);
  assert.match(
    historyValue('assignmentPeriods', [
      { workerOthers: true, workerOtherDetails: 'External crew', vehicleOthers: true },
    ]),
    /Workers: Others: External crew\nVehicles: Others/,
  );
});

test('history handles creation, cleared text, status, Others and incomplete legacy entries', () => {
  assert.equal(historyValue('hireType', 'daily'), 'Daily / one-off');
  assert.equal(historyValue('state', 'cancelled'), 'Cancelled');
  assert.equal(historyValue('workerOthers', true), 'Yes');
  assert.equal(historyValue('notes', ''), 'Not recorded');
  assert.equal(historyValue('plannedEnd', 'invalid'), 'Date not recorded');
  assert.equal(historyValue('vehicles', [{}]), 'Registration not recorded');
  assert.deepEqual(historyChanges(undefined), []);
  assert.deepEqual(historyChanges({ changes: { title: null }, version: 1 }), []);
  assert.deepEqual(historyChanges({ changes: { title: { before: null, after: 'Lifting job' } } }), [
    { field: 'title', label: 'Job title', before: 'Not recorded', after: 'Lifting job' },
  ]);
});
