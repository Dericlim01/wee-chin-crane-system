import { HttpError, type Identity } from '../../../shared/access.js';

export function must(actor: Identity, permission: string) {
  if (!actor.permissions.includes(permission))
    throw new HttpError(403, 'You do not have permission for this planning action.');
}
