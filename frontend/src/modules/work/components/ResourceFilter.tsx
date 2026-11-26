import { useEffect, useState } from 'react';
import { api } from '../../../shared/api/client';
import { err } from '../work.utils';
export function ResourceFilter({
  kind,
  value,
  onChange,
}: {
  kind: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const label = kind.charAt(0).toUpperCase() + kind.slice(1);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<{ id: string; label: string }[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    setError('');
    api<{ items: { id: string; label: string }[] }>(
      '/work-resources?' + new URLSearchParams({ kind, search, page: String(page) }),
    )
      .then((r) => {
        if (live) setItems(r.items);
      })
      .catch((e) => {
        if (live) setError(err(e));
      });
    return () => {
      live = false;
    };
  }, [kind, search, page]);
  return (
    <div className="resource-filter">
      <label>
        Find {kind}
        <input
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
      </label>
      <label>
        {label} filter
        <select value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">All {kind}s</option>
          {value && !items.some((i) => i.id === value) && (
            <option value={value}>Selected {kind}</option>
          )}
          {items.map((i) => (
            <option key={i.id} value={i.id}>
              {i.label}
            </option>
          ))}
        </select>
      </label>
      <div className="actions">
        <button disabled={page === 1} onClick={() => setPage((p) => p - 1)}>
          Previous {kind} choices
        </button>
        <button disabled={items.length < 20} onClick={() => setPage((p) => p + 1)}>
          Next {kind} choices
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
