import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jobFormChanged, jobFormValues } from '../frontend/src/modules/jobs/job-form.js';
import type { Job } from '../frontend/src/modules/jobs/jobs.types.js';

const job: Job = {
  id: 'job',
  reference: 'JB-1',
  title: 'Lifting job',
  customerName: 'Customer',
  customerContact: '',
  notes: '',
  site: 'Site',
  hireType: 'daily',
  state: 'draft',
  plannedStart: '2026-11-23T00:00:17.000Z',
  plannedEnd: '2026-11-23T09:00:23.000Z',
  workers: [
    { id: 'b', identity: { displayName: 'Bob' } },
    { id: 'a', identity: { displayName: 'Ali' } },
  ],
  vehicles: [],
  assignmentPeriods: [],
  needsReview: false,
  reviewIssues: [],
};

test('unchanged job fields, restored edits, whitespace and reordered selections do not enable saving', () => {
  const values = jobFormValues(job);
  assert(!jobFormChanged(job, values));
  assert(!jobFormChanged(job, { ...values, title: ' Lifting job ', workerIds: ['a', 'b'] }));
  assert(jobFormChanged(job, { ...values, title: 'Updated job' }));
  assert(!jobFormChanged(job, { ...values, title: job.title }));
  assert.deepEqual(values.workerIds, ['b', 'a']);
});

test('job edits detect dates, selections, Others and hire type while creation remains available', () => {
  const values = jobFormValues(job);
  for (const edit of [
    { plannedEnd: '2026-11-23T18:00' },
    { workerIds: ['a'] },
    { workerOthers: true, workerIds: [] },
    { workerOtherDetails: 'External crew' },
    { hireType: 'monthly' as const },
    { customerContact: '0123456789' },
    { notes: 'Updated' },
  ])
    assert(jobFormChanged(job, { ...values, ...edit }));
  assert(jobFormChanged(null, jobFormValues(null)));
});
