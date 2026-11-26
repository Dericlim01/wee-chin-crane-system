export type StaffMember = {
  id: string;
  displayName: string;
  role: string;
  active: boolean;
  code: string | null;
  workerId: string | null;
  workerVersion: number | null;
  accountId: string | null;
  username: string | null;
  loginActive: boolean | null;
};
export type StaffSort = 'displayName' | 'code' | 'username' | 'role' | 'active' | 'login';
export type StaffPage = { items: StaffMember[]; total: number; page: number; pageSize: number };
export type StaffQuery = {
  search: string;
  role: string;
  status: string;
  sort: StaffSort;
  direction: 'asc' | 'desc';
  page: number;
  pageSize: number;
};
export type StaffScreen = { kind: 'list' } | { kind: 'create' } | { kind: 'edit'; id: string };
