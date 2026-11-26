import { useEffect, useState } from 'react';
import { api } from '../../../shared/api/client';
import { Page } from '../breakdowns.types';
export function ReportVehicleFilter({
  value,
  onChange,
  canSubmit,
  onError,
}: {
  value: string;
  onChange: (v: string) => void;
  canSubmit: boolean;
  onError: (e: unknown) => void;
}) {
  const [search, setSearch] = useState('');
  const [vehicles, setVehicles] = useState<{ id: string; assetCode: string }[]>([]);
  useEffect(() => {
    let c = false;
    const t = setTimeout(() => {
      api<Page<{ id: string; assetCode: string }>>(
        `${canSubmit ? '/breakdown-vehicles' : '/breakdown-report-vehicles'}?pageSize=100&search=${encodeURIComponent(search)}`,
      )
        .then((r) => {
          if (!c) setVehicles(r.items);
        })
        .catch((e) => {
          if (!c) onError(e);
        });
    }, 200);
    return () => {
      c = true;
      clearTimeout(t);
    };
  }, [search, canSubmit]);
  return (
    <>
      <label>
        Vehicle filter
        <select value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">All vehicles</option>
          {vehicles.map((v) => (
            <option key={v.id} value={v.id}>
              {v.assetCode}
            </option>
          ))}
        </select>
        <small>Up to 100 matches; narrow search.</small>
      </label>
      <label className="span-full">
        Find vehicle by asset or registration
        <input value={search} onChange={(e) => setSearch(e.target.value)} maxLength={100} />
      </label>
    </>
  );
}
