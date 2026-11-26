import React, { useEffect, useState } from 'react';
import { api } from '../../../shared/api/client';
import { validJobDate } from '../job-dates';
import { Assignment, JobResource } from '../jobs.types';
import { availableFirst, errorText, iso, resourceLabel } from '../jobs.utils';
import { ResourceSearch } from './ResourceSearch';
export type ResourcePickerProps = {
  kind: 'worker' | 'vehicle';
  compact?: boolean;
  excludeJobId?: string;
  selected: string[];
  onChange: (ids: string[]) => void;
  start: string;
  end: string;
  initial: Assignment[];
  error?: string;
  required?: boolean;
  label?: string;
  others?: boolean;
  otherDetails?: string;
  detailsError?: string;
  onOthersChange?: (value: boolean) => void;
  onOtherDetailsChange?: (value: string) => void;
};
export function ResourcePicker({
  compact = false,
  kind,
  excludeJobId,
  selected,
  onChange,
  start,
  end,
  initial,
  error: fieldError,
  required = false,
  label = kind === 'worker' ? 'Workers' : 'Vehicles',
  others = false,
  otherDetails = '',
  detailsError,
  onOthersChange,
  onOtherDetailsChange,
}: ResourcePickerProps) {
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(20);
  const [resources, setResources] = useState<JobResource[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState('');
  const [resourceNames, setResourceNames] = useState<Record<string, string>>(
    Object.fromEntries(initial.map((r) => [r.id, resourceLabel(kind, r.identity)])),
  );
  const errorId = React.useId();
  useEffect(() => {
    let gone = false;
    setResources(null);
    setError('');
    if (others) {
      setResources([]);
      setHasMore(false);
      return;
    }
    async function load() {
      const items: JobResource[] = [];
      let hasMore = false;
      for (let page = 1; items.length < limit; page++) {
        let query = `kind=${kind}&page=${page}&pageSize=20&search=${encodeURIComponent(search)}`;
        if (validJobDate(start, true) && validJobDate(end, true) && end > start)
          query += `&plannedStart=${encodeURIComponent(iso(start)!)}&plannedEnd=${encodeURIComponent(iso(end)!)}`;
        if (excludeJobId) query += '&excludeJobId=' + encodeURIComponent(excludeJobId);
        const r = await api<{ items: JobResource[] }>('/job-resources?' + query);
        if (gone) return;
        items.push(...r.items);
        hasMore = r.items.length === 20;
        if (!hasMore) break;
      }
      setResources(availableFirst(items));
      setHasMore(hasMore);
      setResourceNames((n) => ({
        ...n,
        ...Object.fromEntries(items.map((x) => [x.id, resourceLabel(kind, x)])),
      }));
    }
    void load().catch((e) => {
      if (!gone) setError(errorText(e));
    });
    return () => {
      gone = true;
    };
  }, [kind, search, limit, start, end, others]);
  const othersChoice = onOthersChange && (
    <label className="job-selection-check job-others-choice">
      <input
        type="checkbox"
        checked={others}
        onChange={(event) => onOthersChange(event.target.checked)}
      />
      Others
    </label>
  );
  const otherDetailsField = others && (
    <label>
      Other {kind} details (optional)
      <textarea
        rows={2}
        maxLength={2000}
        value={otherDetails}
        onChange={(event) => onOtherDetailsChange?.(event.target.value)}
        aria-invalid={!!detailsError}
      />
      {detailsError && <span className="field-error">{detailsError}</span>}
    </label>
  );
  return (
    <fieldset
      className={`job-picker${compact ? ' job-picker-compact' : ''}`}
      aria-invalid={!!fieldError}
      aria-describedby={fieldError ? errorId : undefined}
    >
      <legend>
        {required && (
          <span className="required-mark" aria-hidden="true">
            *
          </span>
        )}
        {label}
      </legend>
      {fieldError && (
        <p className="field-error" id={errorId}>
          {fieldError}
        </p>
      )}
      <ResourceSearch
        compact={compact}
        selectedNames={resourceNames}
        kind={kind}
        label={label}
        search={search}
        onSearchChange={(value) => {
          setSearch(value);
          setLimit(20);
        }}
        items={resources ?? []}
        selected={selected}
        onChange={onChange}
        disabled={others}
        loading={resources === null && !error && !others}
        required={required}
        invalid={!!fieldError}
        errorId={fieldError ? errorId : undefined}
        error={error}
        hasMore={hasMore && resources !== null}
        onShowMore={() => setLimit((n) => n + 20)}
      />
      <p>
        Selected:{' '}
        {others
          ? 'Others'
          : selected.map((id) => resourceNames[id] || resourceLabel(kind, {})).join(', ') || 'None'}
      </p>
      {othersChoice}
      {otherDetailsField}
      {!compact && (
        <div className="job-selected-chips">
          {!others &&
            selected.map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => onChange(selected.filter((v) => v !== id))}
              >
                Remove {resourceNames[id] || resourceLabel(kind, {})}
              </button>
            ))}
        </div>
      )}
    </fieldset>
  );
}
