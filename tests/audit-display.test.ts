import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  actionLabel,
  actionStyle,
  auditChanges,
  auditValue,
} from '../frontend/src/modules/admin/audit.utils.js';
import type { Audit } from '../frontend/src/modules/admin/audit.types.js';

const entry = (action: string, details: object): Audit => ({
  id: '1',
  action,
  details,
  actor_type: 'user',
  actor_username: 'admin',
  target: null,
  created_at: '2026-11-22T07:00:00Z',
});
test('audit actions use readable labels and consistent badge icons', () => {
  assert.equal(actionLabel('job.edited'), 'Job edited');
  assert.equal(actionLabel('job.edited', { changes: {} }), 'Job saved (no changes)');
  assert.equal(actionLabel('security.login_requirement.updated'), 'Sign-in requirement changed');
  assert.equal(actionStyle('account.login').tone, 'purple');
  assert.equal(actionStyle('job.scheduled').icon, 'calendar');
  assert.equal(actionLabel('vehicle.archived'), 'Vehicle archived');
});
test('audit details explain job, account, permission and security changes without raw field names', () => {
  assert.deepEqual(
    auditChanges(
      entry('job.edited', {
        changes: { plannedEnd: { before: '2026-11-24T09:00:00Z', after: '2026-11-25T09:00:00Z' } },
      }),
    ).map(({ label, before, after }) => ({ label, before, after })),
    [{ label: 'End date & time', before: '24/11/2026 17:00', after: '25/11/2026 17:00' }],
  );
  assert.deepEqual(
    auditChanges(
      entry('account.updated', {
        before: { role: 'worker', active: true },
        after: { role: 'clerk', active: true },
      }),
    ),
    [{ key: 'role', label: 'Role', before: 'worker', after: 'clerk' }],
  );
  assert.equal(
    auditChanges(entry('permissions.updated', { before: [], after: ['jobs.schedule'] }))[0].label,
    'Permissions',
  );
  assert.deepEqual(
    auditChanges(entry('security.login_requirement.updated', { before: false, after: true })),
    [{ key: 'value', label: 'Sign-in required', before: 'No', after: 'Yes' }],
  );
  assert.equal(auditValue('2026-11-22T16:15:20Z'), '23/11/2026, 00:15:20');
  assert.equal(auditValue(null), 'Not recorded');
  assert.equal(auditValue({ reason: '<script>text</script>' }), 'Reason: <script>text</script>');
});
