import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../../shared/api/client';
import { DocumentResults } from './components/DocumentResults';
import { DocumentIcon } from './components/DocumentIcon';
import { DocumentRegisterHero } from './components/DocumentRegisterHero';
import { DocumentSummary } from './components/DocumentSummary';
import { Notice } from './components/Notice';
import { AccessError, OverviewRow, Page } from './documents.types';
import { calendarLabel, caution, statusLabels } from './documents.utils';
import {
  defaultDocumentQuery as initialQuery,
  readDocumentQuery,
  documentListPath,
} from './document-list-query';
import './document-register.css';
export function DocumentsOverview({
  permissions,
  onAccessError,
  onOpenDocument,
}: {
  permissions: string[];
  onAccessError: AccessError;
  onOpenDocument: (vehicleId: string, typeCode: string) => void;
}) {
  const [data, setData] = useState<(Page<OverviewRow> & { today: string }) | null>(null);
  const [types, setTypes] = useState<{ code: string; name: string }[]>([]);
  const [query, setQuery] = useState(() => readDocumentQuery(window.location.search));
  const [search, setSearch] = useState(query.search);
  const [typeError, setTypeError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const allowed = ['app.access', 'vehicles.read', 'documents.read'].every((p) =>
    permissions.includes(p),
  );
  const accessRef = useRef(onAccessError);
  accessRef.current = onAccessError;
  useEffect(() => {
    if (allowed && window.location.pathname === '/documents')
      window.history.replaceState(window.history.state, '', documentListPath(query));
  }, [query, allowed]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQuery((current) =>
        current.search === search ? current : { ...current, search, page: 1 },
      );
    }, 200);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    if (!allowed) return;
    let cancelled = false;
    setTypeError('');
    api<typeof types>('/document-types')
      .then((result) => {
        if (!cancelled) setTypes(result);
      })
      .catch((error) => {
        if (cancelled) return;
        setTypeError(error.message);
        if (error instanceof ApiError && [401, 403].includes(error.status))
          accessRef.current(error);
      });
    return () => {
      cancelled = true;
    };
  }, [allowed, attempt]);

  useEffect(() => {
    if (!allowed) return;
    let cancelled = false;
    setLoading(true);
    setError('');
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) if (v !== '') params.set(k, String(v));
    api<typeof data>(`/documents?${params}`)
      .then((d) => {
        if (cancelled || !d) return;
        const lastPage = Math.max(1, Math.ceil(d.total / query.pageSize));
        if (query.page > lastPage) {
          setQuery((current) => ({ ...current, page: lastPage }));
          return;
        }
        setData(d);
      })
      .catch((e) => {
        if (!cancelled) {
          setError(e.message);
          if (e instanceof ApiError && [401, 403].includes(e.status)) accessRef.current(e);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [query, allowed, attempt]);

  const filter = (key: string, value: string | number) =>
    setQuery((q) => ({ ...q, [key]: value, search, page: 1 }));
  if (!allowed)
    return (
      <div className="panel" role="alert">
        Document overview requires vehicle access and documents.read permission.
      </div>
    );

  return (
    <div className="documents-overview-page">
      <DocumentRegisterHero />
      <DocumentSummary archived={query.archived} onAccessError={onAccessError} />
      <section className="panel document-filters" aria-label="Document search and filters">
        <h2>Document Overview</h2>
        <p className="help">
          <DocumentIcon name="info" />
          {caution}
          {data && ` Business date: ${calendarLabel(data.today)} · Asia/Kuala_Lumpur.`}
        </p>
        <div className="document-filter-row">
          <label htmlFor="document-search" className="document-search-field">
            Search documents
            <span className="document-search-input">
              <span className="document-search-vehicle">
                <DocumentIcon name="vehicle" />
              </span>
              <input
                id="document-search"
                type="search"
                maxLength={100}
                placeholder="Registration, brand, model, doc no."
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              <svg
                className="document-search-icon"
                width="19"
                height="19"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                aria-hidden="true"
                focusable="false"
              >
                <circle cx="10.5" cy="10.5" r="6.5" />
                <path d="m15.5 15.5 5 5" />
              </svg>
            </span>
          </label>
          <label htmlFor="document-type-filter">
            Document type
            <select
              id="document-type-filter"
              value={query.typeCode}
              onChange={(e) => filter('typeCode', e.target.value)}
            >
              <option value="">All types</option>
              {types.map((t) => (
                <option key={t.code} value={t.code}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <label htmlFor="document-status-filter">
            Date status
            <select
              id="document-status-filter"
              value={query.status}
              onChange={(e) => filter('status', e.target.value)}
            >
              <option value="">All statuses</option>
              {Object.entries(statusLabels).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label htmlFor="document-archive-filter">
            Vehicles included
            <select
              id="document-archive-filter"
              value={query.archived}
              onChange={(e) => filter('archived', e.target.value)}
            >
              <option value="active">Active vehicles</option>
              <option value="archived">Archived vehicles</option>
              <option value="all">All vehicles</option>
            </select>
          </label>
          <button
            type="button"
            className="quiet document-clear-filters"
            onClick={() => {
              setSearch('');
              setQuery({ ...initialQuery });
            }}
          >
            <DocumentIcon name="refresh" />
            Clear filters
          </button>
        </div>
      </section>
      <Notice error={typeError || error} />
      {(typeError || error) && (
        <button onClick={() => setAttempt((current) => current + 1)}>Retry overview</button>
      )}
      {loading ? (
        <p role="status" className="panel">
          Loading documents…
        </p>
      ) : (
        data &&
        !error && (
          <DocumentResults
            data={data}
            sort={query.sort}
            direction={query.direction}
            onSort={(column) =>
              setQuery((current) => ({
                ...current,
                search,
                sort: column,
                direction: current.sort === column && current.direction === 'asc' ? 'desc' : 'asc',
                page: 1,
              }))
            }
            onPageChange={(page) => setQuery((current) => ({ ...current, page }))}
            onPageSizeChange={(size) => filter('pageSize', size)}
            onOpenDocument={onOpenDocument}
          />
        )
      )}
    </div>
  );
}
