import { useEffect, useState } from 'react';
import { api } from '../../../shared/api/client';
export function ReportChoice({
  kind,
  value,
  required,
  onChange,
}: {
  kind: string;
  value: string;
  required: boolean;
  onChange: (id: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: { id: string; label: string }[]; total: number }>({
    items: [],
    total: 0,
  });
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    setError('');
    api<typeof data>(
      '/report-resources?' + new URLSearchParams({ kind, search, page: String(page) }),
    )
      .then((r) => {
        if (live) setData(r);
      })
      .catch((e) => {
        if (live) setError((e as Error).message);
      });
    return () => {
      live = false;
    };
  }, [kind, search, page]);
  return (
    <div className="job-picker">
      <label>
        Find report {kind}
        <input
          maxLength={100}
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
      </label>
      <label>
        Report {kind}
        <select required={required} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">{required ? 'Select worker' : 'All ' + kind + 's'}</option>
          {value && !data.items.some((i) => i.id === value) && (
            <option value={value}>Selected {kind}</option>
          )}
          {data.items.map((i) => (
            <option key={i.id} value={i.id}>
              {i.label}
            </option>
          ))}
        </select>
      </label>
      <div className="actions">
        <button type="button" disabled={page === 1} onClick={() => setPage((p) => p - 1)}>
          Previous {kind} options
        </button>
        <button
          type="button"
          disabled={page * 20 >= data.total}
          onClick={() => setPage((p) => p + 1)}
        >
          Next {kind} options
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
