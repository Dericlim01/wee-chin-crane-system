import { resourceUnavailable } from '../jobs.utils';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import type { JobResource } from '../jobs.types';
import { ResourceListbox } from './ResourceListbox';

export function ResourceSearch({
  kind,
  label,
  compact = false,
  selectedNames = {},
  search,
  onSearchChange,
  items,
  selected,
  onChange,
  disabled,
  loading,
  required,
  invalid = false,
  errorId,
  error,
  hasMore,
  onShowMore,
}: {
  kind: 'worker' | 'vehicle';
  compact?: boolean;
  selectedNames?: Record<string, string>;
  label: string;
  search: string;
  onSearchChange: (value: string) => void;
  items: JobResource[];
  selected: string[];
  onChange: (ids: string[]) => void;
  disabled: boolean;
  loading: boolean;
  required: boolean;
  invalid?: boolean;
  errorId?: string;
  error: string;
  hasMore: boolean;
  onShowMore: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const expanded = open && !disabled;
  const focused = Math.min(active, Math.max(0, items.length - 1));

  useEffect(() => {
    function outside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, []);
  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);
  useEffect(() => {
    if (expanded)
      document.getElementById(`${listId}-${focused}`)?.scrollIntoView({ block: 'nearest' });
  }, [expanded, focused, listId]);

  function keyboard(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      if (expanded) {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
      }
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      setActive(
        !expanded
          ? event.key === 'ArrowDown'
            ? 0
            : Math.max(0, items.length - 1)
          : Math.max(0, Math.min(focused + (event.key === 'ArrowDown' ? 1 : -1), items.length - 1)),
      );
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (expanded && items[focused]) {
        const id = items[focused].id;
        // Unavailable workers and vehicles can be removed but not added.
        if (resourceUnavailable(items[focused]) && !selected.includes(id)) return;
        onChange(
          selected.includes(id) ? selected.filter((value) => value !== id) : [...selected, id],
        );
      } else setOpen(true);
    }
  }

  const searchInput = (
    <input
      id={listId + '-input'}
      ref={input}
      type="search"
      role="combobox"
      aria-autocomplete="list"
      aria-required={required && !disabled}
      aria-invalid={invalid}
      aria-describedby={errorId}
      aria-expanded={expanded}
      aria-controls={expanded ? listId : undefined}
      aria-activedescendant={expanded && items[focused] ? `${listId}-${focused}` : undefined}
      autoComplete="off"
      maxLength={100}
      placeholder={
        compact && selected.length
          ? ''
          : kind === 'worker'
            ? 'Search and select workers'
            : 'Search and select vehicles'
      }
      value={disabled ? 'Others' : search}
      disabled={disabled}
      onFocus={() => setOpen(true)}
      onClick={() => setOpen(true)}
      onChange={(event) => {
        onSearchChange(event.target.value);
        setActive(0);
        setOpen(true);
      }}
      onKeyDown={keyboard}
    />
  );

  return (
    <div
      ref={root}
      className={`job-resource-search${compact ? ' is-compact' : ''}`}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && expanded) {
          event.preventDefault();
          event.stopPropagation();
          input.current?.focus();
          setOpen(false);
        }
      }}
    >
      {compact ? (
        <>
          <label className="job-resource-compact-label" htmlFor={listId + '-input'}>
            {kind === 'worker'
              ? 'Search workers by name'
              : 'Search vehicles by registration number'}
          </label>
          <div
            className="job-resource-inline-input"
            onClick={(event) => {
              if (!disabled && !(event.target as HTMLElement).closest('button')) {
                input.current?.focus();
                setOpen(true);
              }
            }}
          >
            {!disabled &&
              selected.map((id) => (
                <button
                  key={id}
                  type="button"
                  className="job-resource-chip"
                  aria-label={`Remove ${selectedNames[id] || (kind === 'worker' ? 'worker' : 'vehicle')}`}
                  onClick={() => onChange(selected.filter((value) => value !== id))}
                >
                  {selectedNames[id] || (kind === 'worker' ? 'Worker' : 'Vehicle')}
                  <span aria-hidden="true">×</span>
                </button>
              ))}
            {searchInput}
            <button
              className="job-resource-inline-toggle"
              type="button"
              disabled={disabled}
              aria-label={`Show ${kind} choices`}
              aria-expanded={expanded}
              onClick={() => {
                input.current?.focus();
                setOpen(true);
              }}
            >
              <svg
                width="16"
                height="16"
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
        </>
      ) : (
        <label>
          {kind === 'worker' ? 'Search workers by name' : 'Search vehicles by registration number'}
          {searchInput}
        </label>
      )}

      {expanded && (
        <div className="job-resource-dropdown">
          {error && <p role="alert">{error}</p>}
          <ResourceListbox
            id={listId}
            kind={kind}
            label={`${label} choices`}
            items={items}
            selected={selected}
            onChange={onChange}
            loading={loading}
            required={required}
            activeIndex={focused}
            onActiveIndexChange={setActive}
            searchInput={input}
          />
          {hasMore && (
            <button type="button" onClick={onShowMore}>
              Show more {kind}s
            </button>
          )}
        </div>
      )}
    </div>
  );
}
