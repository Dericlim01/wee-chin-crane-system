export type Audit = {
  id: string;
  created_at: string;
  actor_type: string;
  actor_username: string | null;
  action: string;
  target: string | null;
  details: object;
};
export type AuditSort = 'createdAt' | 'actor' | 'action' | 'target';
export type AuditSummaryData = {
  total: number;
  accounts: number;
  permissions: number;
  security: number;
};
export type AuditPage = {
  items: Audit[];
  total: number;
  page: number;
  pageSize: number;
  summary?: AuditSummaryData;
  actions?: string[];
  targetTypes?: string[];
};
export type AuditQuery = {
  page: number;
  pageSize: number;
  sort: AuditSort;
  direction: 'asc' | 'desc';
  search: string;
  action: string;
  targetType: string;
  from: string;
  to: string;
};
