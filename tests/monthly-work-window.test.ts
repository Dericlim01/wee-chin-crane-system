import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assertMonthlyWorkWindow } from '../backend/src/app/modules/jobs/monthly-jobs.js';

const periods = [
  {
    start: '2026-09-10T00:00:00Z',
    end: '2026-09-15T00:00:00Z',
    workers: [{ id: 'operator' }],
    vehicles: [{ id: 'crane-a' }],
  },
  {
    start: '2026-09-15T00:00:00Z',
    end: '2026-09-20T00:00:00Z',
    workers: [{ id: 'operator' }],
    vehicles: [{ id: 'crane-b' }],
  },
  {
    start: '2026-09-20T00:00:00Z',
    end: '2026-10-10T00:00:00Z',
    workers: [{ id: 'replacement' }],
    vehicles: [{ id: 'crane-b' }],
  },
];
const db = {
  query: async () => ({ rows: [{ hire_type: 'monthly', assignment_periods: periods }] }),
} as any;

test('monthly work uses the crane and worker effective at the exact replacement boundary', async () => {
  await assertMonthlyWorkWindow(
    db,
    'job',
    'operator',
    'crane-a',
    '2026-09-14T23:00:00Z',
    periods[0].end,
  );
  await assertMonthlyWorkWindow(db, 'job', 'operator', 'crane-b', periods[1].start);
  await assert.rejects(
    assertMonthlyWorkWindow(db, 'job', 'operator', 'crane-a', periods[1].start),
    { status: 409 },
  );
  await assert.rejects(
    assertMonthlyWorkWindow(
      db,
      'job',
      'operator',
      'crane-a',
      '2026-09-14T23:00:00Z',
      '2026-09-15T01:00:00Z',
    ),
    { status: 409 },
  );
  await assert.rejects(
    assertMonthlyWorkWindow(
      db,
      'job',
      'operator',
      'crane-b',
      '2026-09-19T23:00:00Z',
      '2026-09-20T01:00:00Z',
    ),
    { status: 409 },
  );
});

test('unchanged resources can work across adjacent assignment periods', async () => {
  const unchanged = structuredClone(periods);
  unchanged[1].vehicles = [{ id: 'crane-a' }];
  const shared = {
    query: async () => ({ rows: [{ hire_type: 'monthly', assignment_periods: unchanged }] }),
  } as any;
  await assertMonthlyWorkWindow(
    shared,
    'job',
    'operator',
    'crane-a',
    '2026-09-14T23:00:00Z',
    '2026-09-15T01:00:00Z',
  );
});

test('truthful early work and late finishes use the first and last assignments', async () => {
  await assertMonthlyWorkWindow(
    db,
    'job',
    'operator',
    'crane-a',
    '2026-09-09T23:00:00Z',
    '2026-09-10T01:00:00Z',
  );
  await assertMonthlyWorkWindow(
    db,
    'job',
    'replacement',
    'crane-b',
    '2026-10-09T23:00:00Z',
    '2026-10-10T01:00:00Z',
  );
  await assert.rejects(
    assertMonthlyWorkWindow(db, 'job', 'operator', 'crane-a', '2026-10-10T01:00:00Z'),
    { status: 409 },
  );
});

test('daily jobs retain their existing actual work behavior', async () => {
  const daily = {
    query: async () => ({ rows: [{ hire_type: 'daily', assignment_periods: [] }] }),
  } as any;
  await assertMonthlyWorkWindow(daily, 'job', 'worker', 'vehicle', '2026-10-12T00:00:00Z');
});
