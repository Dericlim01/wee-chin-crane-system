export const joins = 'FROM work_sessions s JOIN jobs j ON j.id=s.job_id';

// A scoped history grant must not bypass the own-work response's account privacy.
export const privateActorFields = new Set([
  'actor_id',
  'actorId',
  'ownerAccountId',
  'createdBy',
  'finishedBy',
  'updatedBy',
  'voidedBy',
]);
