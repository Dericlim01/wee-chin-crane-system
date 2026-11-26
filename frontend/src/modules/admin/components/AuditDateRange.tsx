import { useEffect, useId, useRef, useState } from 'react';
import { DateField } from '../../../shared/forms/DateField';
import { formatJobDate, validJobDate } from '../../jobs/job-dates';
import { AuditIcon } from './AuditIcon';
import '../../jobs/jobs.css';

export function AuditDateRange({
  from,
  to,
  onChange,
}: {
  from: string;
  to: string;
  onChange: (from: string, to: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState({ from, to });
  const root = useRef<HTMLDivElement>(null),
    trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    if (open) setDraft({ from, to });
  }, [open, from, to]);
  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  const error = [draft.from, draft.to].some((date) => date && !validJobDate(date))
    ? 'Enter valid dates in dd/mm/yyyy format.'
    : draft.from && draft.to && draft.from > draft.to
      ? 'End date must be on or after start date.'
      : '';
  function close() {
    setOpen(false);
    trigger.current?.focus();
  }
  return (
    <div
      className="audit-date-range"
      ref={root}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          close();
        }
      }}
    >
      <button
        ref={trigger}
        type="button"
        className={from || to ? 'has-value' : ''}
        aria-label="Select date range"
        aria-expanded={open}
        aria-controls={id}
        aria-haspopup="dialog"
        onClick={() => setOpen((value) => !value)}
      >
        <AuditIcon name="calendar" />
        <span>
          {from && to
            ? `${formatJobDate(from)} – ${formatJobDate(to)}`
            : from
              ? `From ${formatJobDate(from)}`
              : to
                ? `Through ${formatJobDate(to)}`
                : 'Select date range'}
        </span>
      </button>
      {open && (
        <div className="audit-date-popover" role="dialog" aria-label="Filter by date range" id={id}>
          <div className="audit-date-heading">
            <strong>Date range · Malaysia time</strong>
            <button type="button" aria-label="Close date range" onClick={close}>
              <AuditIcon name="close" />
            </button>
          </div>
          <div className="audit-date-grid">
            <DateField
              label="Start date"
              value={draft.from}
              onChange={(from) => setDraft((value) => ({ ...value, from }))}
              onInvalid={(from) => setDraft((value) => ({ ...value, from }))}
            />
            <DateField
              label="End date"
              value={draft.to}
              onChange={(to) => setDraft((value) => ({ ...value, to }))}
              onInvalid={(to) => setDraft((value) => ({ ...value, to }))}
            />
          </div>
          {error && (
            <p className="field-error" role="alert">
              {error}
            </p>
          )}
          <div className="audit-date-actions">
            <button
              type="button"
              onClick={() => {
                onChange('', '');
                close();
              }}
            >
              Clear dates
            </button>
            <button
              type="button"
              className="primary"
              disabled={!!error}
              onClick={() => {
                onChange(draft.from, draft.to);
                close();
              }}
            >
              Apply dates
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
