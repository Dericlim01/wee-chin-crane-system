import type { User } from '../../../shared/access.js';
export const safeUser = (u: User) => ({
  id: u.id,
  username: u.username,
  displayName: u.display_name,
  role: u.role,
  active: u.active,
});
