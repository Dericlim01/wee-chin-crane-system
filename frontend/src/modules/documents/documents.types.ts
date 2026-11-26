import { ApiError } from '../../shared/api/client';

export type AccessError = (error: ApiError) => void;

export type Term = {
  id: string;
  documentNumber: string | null;
  issueDate: string | null;
  expiryDate: string;
  notes: string;
  version: number;
  previousTermId: string | null;
  isCurrent: boolean;
  createdAt: string;
  createdBy: string | null;
};

export type Document = {
  code: string;
  name: string;
  applicability: 'required' | 'not_applicable' | null;
  settingsVersion: number;
  status: string;
  current: Term | null;
};

export type Snapshot = { today: string; items: Document[] };

export type Page<T> = { items: T[]; total: number; page: number; pageSize: number };

export type DocumentSummaryData = {
  total: number;
  valid: number;
  missing: number;
  expiringSoon: number;
  today: string;
};

export type OverviewRow = {
  vehicleId: string;
  assetCode: string;
  registrationNumber: string | null;
  brand: string;
  model: string;
  archivedAt: string | null;
  typeCode: string;
  typeName: string;
  applicability: string | null;
  documentNumber: string | null;
  expiryDate: string | null;
  status: string;
};

export type DocumentSort =
  | 'registrationNumber'
  | 'brand'
  | 'model'
  | 'typeName'
  | 'documentNumber'
  | 'expiryDate'
  | 'status';
export type SortDirection = 'asc' | 'desc';
