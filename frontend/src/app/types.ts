export type User = {
  id: string;
  username: string;
  displayName: string;
  role: string;
  active: boolean;
};
export type Session = {
  user: User | null;
  role: string;
  permissions: string[];
  loginRequired: boolean;
  csrfToken: string;
};
export type Role = { name: string; permissions: string[]; defaultPermissions?: string[] };
export type Permission = { name: string; description: string };
