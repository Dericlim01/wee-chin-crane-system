import { VehiclePlate } from '../../../shared/ui/VehiclePlate';
import { useId, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import type { JobResource } from '../jobs.types';
import { resourceLabel, resourceUnavailable } from '../jobs.utils';

export function ResourceListbox({
  kind,
  label,
  items,
  selected,
  disabled = false,
  loading = false,
  required = false,
  onChange,
  id: suppliedId,
  activeIndex,
  onActiveIndexChange,
  searchInput,
}: {
  kind: 'worker' | 'vehicle';
  label: string;
  items: JobResource[];
  selected: string[];
  disabled?: boolean;
  loading?: boolean;
  required?: boolean;
  onChange: (ids: string[]) => void;
  id?: string;
  activeIndex?: number;
  onActiveIndexChange?: (index: number) => void;
  searchInput?: RefObject<HTMLInputElement | null>;
}) {
  const generatedId = useId();
  const id = suppliedId ?? generatedId;
  const root = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const focused = Math.min(activeIndex ?? active, Math.max(0, items.length - 1));
  const changeActive = onActiveIndexChange ?? setActive;
  function toggle(item: JobResource) {
    if (disabled) return;
    // Unavailable workers and vehicles can be removed but not added.
    if (resourceUnavailable(item) && !selected.includes(item.id)) return;
    onChange(
      selected.includes(item.id)
        ? selected.filter((value) => value !== item.id)
        : [...selected, item.id],
    );
  }
  function keyboard(event: KeyboardEvent) {
    if (disabled || !items.length) return;
    let next = focused;
    if (event.key === 'ArrowDown') next = Math.min(focused + 1, items.length - 1);
    else if (event.key === 'ArrowUp') next = Math.max(0, focused - 1);
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = items.length - 1;
    else if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      toggle(items[focused]);
      return;
    } else return;
    event.preventDefault();
    changeActive(next);
    document.getElementById(`${id}-${next}`)?.scrollIntoView({ block: 'nearest' });
  }
  return (
    <div
      className="job-resource-list"
      id={id}
      ref={root}
      role="listbox"
      aria-label={label}
      aria-multiselectable="true"
      aria-disabled={disabled}
      aria-busy={loading}
      aria-required={required && !disabled}
      aria-activedescendant={!disabled && items[focused] ? `${id}-${focused}` : undefined}
      tabIndex={disabled || searchInput ? -1 : 0}
      onKeyDown={keyboard}
      onMouseDown={
        searchInput
          ? (event) => {
              if ((event.target as HTMLElement).closest('[role="option"]')) event.preventDefault();
            }
          : undefined
      }
    >
      {items.map((item, index) => (
        <div
          key={item.id}
          id={`${id}-${index}`}
          role="option"
          className={`job-resource ${index === focused ? 'is-active' : ''}${resourceUnavailable(item) ? ' is-unavailable' : ''}`}
          aria-selected={selected.includes(item.id)}
          aria-disabled={resourceUnavailable(item) && !selected.includes(item.id)}
          onClick={() => {
            (searchInput?.current ?? root.current)?.focus();
            changeActive(index);
            toggle(item);
          }}
        >
          <span className="job-option-check" aria-hidden="true">
            {selected.includes(item.id) ? '✓' : ''}
          </span>
          <span className="job-resource-label">
            {kind === 'vehicle' ? (
              <VehiclePlate
                registration={item.registrationNumber}
                assetCode={item.assetCode}
                detail={[item.assetCode, item.type].filter(Boolean).join(' · ')}
              />
            ) : (
              resourceLabel(kind, item)
            )}
            {resourceUnavailable(item) && (
              <small className="job-resource-reason">
                {selected.includes(item.id) ? 'Selected but unavailable: ' : 'Unavailable: '}
                {[
                  ...item.issues,
                  ...(item.conflicts ?? []).map(
                    (c) =>
                      'Booked: ' +
                      (c.reference ? c.reference + (c.title ? ' · ' + c.title : '') : c.message),
                  ),
                ].join(' ')}
              </small>
            )}
          </span>
        </div>
      ))}
      {!items.length && (
        <p className="job-list-empty">
          {disabled ? 'Others selected' : loading ? `Loading ${kind}s...` : `No matching ${kind}s.`}
        </p>
      )}
    </div>
  );
}
