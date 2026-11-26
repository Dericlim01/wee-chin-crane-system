import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  expiryLabel,
  hasOfficeOverview,
  timeLabel,
} from '../frontend/src/modules/overview/overview.utils.js';
import type { Session } from '../frontend/src/app/types.js';

test('office overview respects office roles and independently available viewing permissions', () => {
  const session = (role: string, permissions: string[]) => ({ role, permissions }) as Session;
  assert(hasOfficeOverview(session('clerk', ['jobs.all'])));
  assert(hasOfficeOverview(session('supervisor', ['vehicles.read', 'documents.read'])));
  assert(!hasOfficeOverview(session('worker', ['vehicles.read', 'documents.read'])));
  assert(!hasOfficeOverview(session('clerk', ['documents.read'])));
  assert(!hasOfficeOverview(session('clerk', [])));
});
test('expiry urgency and job times use calendar days and Malaysian time', () => {
  assert.equal(expiryLabel(-1), '1 day overdue');
  assert.equal(expiryLabel(-4), '4 days overdue');
  assert.equal(expiryLabel(0), 'Expires today');
  assert.equal(expiryLabel(1), 'Expires tomorrow');
  assert.equal(expiryLabel(30), 'In 30 days');
  assert.equal(timeLabel('2026-11-22T00:00:00Z'), '08:00');
  assert.equal(timeLabel('2026-11-22T16:00:00Z'), '00:00');
});
