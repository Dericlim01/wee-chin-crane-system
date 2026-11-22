import { useEffect, useId, useRef, useState } from 'react';
import { api, ApiError } from '../../../shared/api/client';
import type { Page, Props } from '../breakdowns.types';
import { status } from '../breakdowns.utils';

type Choice = {
  id: string;
  registrationNumber: string | null;
  operationalStatus: string;
  pendingBreakdowns: number;
};
const registration = (vehicle: Choice) => vehicle.registrationNumber || 'Registration not recorded';

export function BreakdownVehicleField({
  value,
  onChange,
  onAccessError,
  disabled,
}: {
  value: string;
  onChange: (id: string) => void;
  onAccessError: Props['onAccessError'];
  disabled: boolean;
}) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const access = useRef(onAccessError);
  access.current = onAccessError;
  const [text, setText] = useState(value ? 'Selected vehicle' : '');
  const [search, setSearch] = useState('');
  const [items, setItems] = useState<Choice[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const focused = Math.min(active, Math.max(0, items.length - 1));
  const expanded = open && !disabled;

  useEffect(() => {
    input.current?.setCustomValidity(value ? '' : 'Choose a vehicle from the list.');
  }, [value]);
  useEffect(() => {
    const selected = items.find((item) => item.id === value);
    if (selected) setText(registration(selected));
  }, [value, items]);
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    const timer = window.setTimeout(() => {
      api<Page<Choice>>(
        `/breakdown-vehicles?pageSize=20&page=${page}&search=${encodeURIComponent(search)}`,
      )
        .then((result) => {
          if (cancelled) return;
          setItems((current) => (page === 1 ? result.items : [...current, ...result.items]));
          setTotal(result.total);
        })
        .catch((failure) => {
          if (cancelled) return;
          setError((failure as Error).message);
          if (failure instanceof ApiError && [401, 403].includes(failure.status))
            access.current(failure);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [search, page, revision]);
  useEffect(() => {
    if (expanded)
      document.getElementById(`${id}-option-${focused}`)?.scrollIntoView({ block: 'nearest' });
  }, [expanded, focused, id]);
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, []);

  function choose(vehicle: Choice) {
    onChange(vehicle.id);
    setText(registration(vehicle));
    setOpen(false);
    input.current?.focus();
  }
  return (
    <div
      className="breakdown-vehicle-field"
      ref={root}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <label htmlFor={`${id}-input`}>
        <span className="breakdown-field-label">
          <span className="breakdown-required-mark" aria-hidden="true">
            *
          </span>
          Vehicle
        </span>
      </label>
      <div className="breakdown-vehicle-input">
        <input
          id={`${id}-input`}
          ref={input}
          type="text"
          role="combobox"
          autoComplete="off"
          required
          aria-required="true"
          aria-autocomplete="list"
          aria-expanded={expanded}
          aria-controls={expanded ? `${id}-list` : undefined}
          aria-activedescendant={expanded && items[focused] ? `${id}-option-${focused}` : undefined}
          placeholder="Select or search by registration, brand or model"
          maxLength={100}
          value={text}
          disabled={disabled}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onChange={(event) => {
            setText(event.target.value);
            setSearch(event.target.value);
            onChange('');
            setItems([]);
            setPage(1);
            setActive(0);
            setLoading(true);
            setOpen(true);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && expanded) {
              event.preventDefault();
              event.stopPropagation();
              setOpen(false);
            } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              setOpen(true);
              setActive(
                !expanded
                  ? 0
                  : Math.max(
                      0,
                      Math.min(focused + (event.key === 'ArrowDown' ? 1 : -1), items.length - 1),
                    ),
              );
            } else if (event.key === 'Enter' && expanded) {
              event.preventDefault();
              if (items[focused] && !loading) choose(items[focused]);
            }
          }}
        />
        <button
          type="button"
          className="breakdown-vehicle-toggle"
          disabled={disabled}
          aria-label="Show vehicle choices"
          aria-expanded={expanded}
          aria-controls={expanded ? `${id}-list` : undefined}
          onClick={() => {
            input.current?.focus();
            setOpen(true);
          }}
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            aria-hidden="true"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
      </div>
      {expanded && (
        <div className="breakdown-vehicle-dropdown">
          <div id={`${id}-list`} role="listbox" aria-label="Vehicle choices" aria-busy={loading}>
            {items.map((vehicle, index) => (
              <div
                key={vehicle.id}
                id={`${id}-option-${index}`}
                role="option"
                aria-selected={value === vehicle.id}
                className={`breakdown-vehicle-option${index === focused ? ' is-active' : ''}`}
                onPointerDown={(event) => event.preventDefault()}
                onMouseMove={() => setActive(index)}
                onClick={() => choose(vehicle)}
              >
                <strong>{registration(vehicle)}</strong>
                <small>
                  {status[vehicle.operationalStatus]}
                  {vehicle.pendingBreakdowns ? ' · Breakdown awaiting review' : ''}
                </small>
              </div>
            ))}
          </div>
          {loading && <p role="status">Loading vehicles…</p>}
          {error ? (
            <p role="alert">
              {error}{' '}
              <button type="button" onClick={() => setRevision((current) => current + 1)}>
                Retry vehicles
              </button>
            </p>
          ) : (
            !loading && !items.length && <p>No matching vehicles.</p>
          )}
          {!error && items.length < total && (
            <button
              type="button"
              disabled={loading}
              onClick={() => setPage((current) => current + 1)}
            >
              Show more vehicles
            </button>
          )}
        </div>
      )}
    </div>
  );
}
