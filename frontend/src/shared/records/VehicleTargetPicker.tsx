import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../api/client';
export function VehicleTargetPicker({
  onPick,
  onBack,
  onAccessError,
}: {
  onPick: (id: string) => void;
  onBack: () => void;
  onAccessError: (error: ApiError) => void;
}) {
  const [search, setSearch] = useState(''),
    [vehicles, setVehicles] = useState<
      { id: string; registrationNumber: string | null; brand: string; model: string }[]
    >([]),
    [selected, setSelected] = useState(''),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(''),
    [revision, setRevision] = useState(0);
  const access = useRef(onAccessError);
  access.current = onAccessError;
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    const timer = setTimeout(() => {
      api<{ items: typeof vehicles }>(
        '/vehicles?archived=active&pageSize=100&search=' + encodeURIComponent(search),
      )
        .then((r) => {
          if (!cancelled) setVehicles(r.items);
        })
        .catch((e) => {
          if (!cancelled) {
            setError(e.message);
            if (e instanceof ApiError && [401, 403].includes(e.status)) access.current(e);
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [search, revision]);
  return (
    <section className="panel">
      <h2>Choose a vehicle</h2>
      <p>Select the vehicle for this new record.</p>
      <label>
        Search by registration
        <input
          value={search}
          maxLength={100}
          onChange={(e) => {
            setSearch(e.target.value);
            setSelected('');
          }}
        />
      </label>
      <label>
        Vehicle
        <select
          value={selected}
          disabled={loading || !!error}
          onChange={(e) => setSelected(e.target.value)}
        >
          <option value="">{loading ? 'Loading vehicles…' : 'Choose a vehicle'}</option>
          {vehicles.map((v) => (
            <option value={v.id} key={v.id}>
              {v.registrationNumber || 'Registration not recorded'} · {v.brand} {v.model}
            </option>
          ))}
        </select>
      </label>
      <p className="help">Up to 100 matches. Narrow the search if needed.</p>
      {error && (
        <p role="alert">
          {error} <button onClick={() => setRevision((v) => v + 1)}>Retry vehicles</button>
        </p>
      )}
      <div className="actions">
        <button
          className="primary"
          disabled={!selected || loading || !!error}
          onClick={() => onPick(selected)}
        >
          Continue
        </button>
        <button onClick={onBack}>Cancel</button>
      </div>
    </section>
  );
}
