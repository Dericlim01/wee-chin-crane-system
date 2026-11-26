import type { DocumentSort, SortDirection } from './documents.types';
import { statusLabels } from './documents.utils';

export const defaultDocumentQuery = {
  search: '',
  typeCode: '',
  status: '',
  archived: 'active',
  sort: 'registrationNumber' as DocumentSort,
  direction: 'asc' as SortDirection,
  page: 1,
  pageSize: 5,
};
export type DocumentQuery = typeof defaultDocumentQuery;
export function readDocumentQuery(search: string): DocumentQuery {
  const p = new URLSearchParams(search),
    defaults = defaultDocumentQuery;
  const sort = p.get('sort') ?? '',
    page = Number(p.get('page')),
    size = Number(p.get('pageSize'));
  return {
    search: (p.get('search') ?? '').slice(0, 100),
    typeCode: /^[A-Z][A-Z0-9_]{0,39}$/.test((p.get('typeCode') ?? '').trim().toUpperCase())
      ? p.get('typeCode')!.trim().toUpperCase()
      : '',
    status: Object.hasOwn(statusLabels, p.get('status') ?? '') ? p.get('status')! : '',
    archived: ['active', 'archived', 'all'].includes(p.get('archived') ?? '')
      ? p.get('archived')!
      : defaults.archived,
    sort: [
      'registrationNumber',
      'brand',
      'model',
      'typeName',
      'documentNumber',
      'expiryDate',
      'status',
    ].includes(sort)
      ? (sort as DocumentSort)
      : defaults.sort,
    direction: p.get('direction') === 'desc' ? 'desc' : 'asc',
    page: Number.isInteger(page) && page >= 1 && page <= 100000 ? page : 1,
    pageSize: [5, 10, 20, 50, 100].includes(size) ? size : 5,
  };
}
export function documentListPath(query: DocumentQuery) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query))
    if (value !== defaultDocumentQuery[key as keyof DocumentQuery]) params.set(key, String(value));
  return '/documents' + (params.size ? '?' + params : '');
}
