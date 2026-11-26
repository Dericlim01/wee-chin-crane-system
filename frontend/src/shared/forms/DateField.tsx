import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import {
  calendarDays,
  formatJobDate,
  malaysiaToday,
  parseJobDate,
  shiftMonth,
  validJobDate,
} from './dates';

// Values arrive as yyyy-mm-dd (date) or yyyy-mm-ddTHH:mm (date and time); some records carry
// seconds. Seconds are shown as minutes but the original value is kept until the user changes it.
function minutePrecision(value: string, time: boolean) {
  return time && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(value) ? value.slice(0, 16) : value;
}

const calendarWidth = 290;

/**
 * The one date / date-and-time box used across the app: typed as dd/mm/yyyy or
 * dd/mm/yyyy HH:mm (Malaysia time), with the same calendar popup everywhere.
 */
export function DateField({
  id: givenId,
  label,
  value,
  onChange,
  onInvalid,
  time = false,
  required = false,
  error,
  disabled = false,
  min,
  max,
  className,
}: {
  id?: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  onInvalid?: (value: string) => void;
  time?: boolean;
  required?: boolean;
  error?: string;
  disabled?: boolean;
  /** Earliest allowed date, yyyy-mm-dd. */
  min?: string;
  /** Latest allowed date, yyyy-mm-dd. */
  max?: string;
  className?: string;
}) {
  const generatedId = useId();
  const id = givenId ?? generatedId;
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const shown = minutePrecision(value, time);
  const [text, setText] = useState(formatJobDate(shown, time));
  const [open, setOpen] = useState(false);
  const [alignEnd, setAlignEnd] = useState(false);
  const [month, setMonth] = useState(
    (validJobDate(shown, time) ? shown : malaysiaToday()).slice(0, 7),
  );
  const selected = validJobDate(shown, time) ? shown.slice(0, 10) : '';
  const clock = time && validJobDate(shown, true) ? shown.slice(11, 16) : '08:00';
  const [typedError, setTypedError] = useState('');
  const format = time ? 'dd/mm/yyyy HH:mm' : 'dd/mm/yyyy';

  useEffect(() => {
    setText(formatJobDate(minutePrecision(value, time), time));
  }, [value, time]);
  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);
  // Same rule everywhere: the calendar lines up with the field's left edge, and only lines up
  // with its right edge when there is not enough room on screen to the right.
  useLayoutEffect(() => {
    if (!open || !root.current) return;
    const box = root.current.getBoundingClientRect();
    setAlignEnd(box.left + calendarWidth > window.innerWidth - 8 && box.right >= calendarWidth);
  }, [open]);

  function outOfRange(date: string) {
    return (!!min && date < min) || (!!max && date > max);
  }
  function rangeMessage() {
    if (min && max) return `Choose a date from ${formatJobDate(min)} to ${formatJobDate(max)}.`;
    if (min) return `Choose a date on or after ${formatJobDate(min)}.`;
    return `Choose a date on or before ${formatJobDate(max!)}.`;
  }
  function show() {
    if (disabled) return;
    if (!open) setMonth((selected || malaysiaToday()).slice(0, 7));
    setOpen(true);
  }
  function choose(date: string, hour = clock) {
    const next = date + (time ? 'T' + hour : '');
    setText(formatJobDate(next, time));
    setTypedError('');
    onChange(next);
    if (!time) setOpen(false);
  }
  const message = error || typedError;
  return (
    <div
      className={'date-field' + (className ? ' ' + className : '')}
      ref={root}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.stopPropagation();
          setOpen(false);
          input.current?.focus();
        }
      }}
    >
      <label htmlFor={id}>
        {required && (
          <span className="required-mark" aria-hidden="true">
            *
          </span>
        )}
        {label}
      </label>
      <div className="date-field-input">
        <input
          id={id}
          ref={input}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder={format}
          value={text}
          required={required}
          disabled={disabled}
          aria-invalid={!!message}
          aria-describedby={message ? id + '-error' : undefined}
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-controls={id + '-calendar'}
          onClick={show}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              show();
            }
            if (e.key === 'Enter' && open) {
              e.preventDefault();
              setOpen(false);
            }
          }}
          onBlur={() => {
            const parsed = parseJobDate(text, time);
            if (text && !parsed)
              setTypedError(`Enter a valid ${time ? 'date and time' : 'date'} (${format}).`);
            else if (parsed && outOfRange(parsed.slice(0, 10))) setTypedError(rangeMessage());
          }}
          onChange={(e) => {
            const next = e.target.value;
            setText(next);
            show();
            setTypedError('');
            const parsed = parseJobDate(next, time);
            if (!next || parsed) onChange(parsed || '');
            else onInvalid?.(next);
          }}
        />
        <button
          type="button"
          disabled={disabled}
          aria-label={`Open ${label.toLowerCase()} calendar`}
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-controls={id + '-calendar'}
          onClick={show}
        >
          <svg
            aria-hidden="true"
            width="19"
            height="19"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          >
            <rect x="3" y="5" width="18" height="16" rx="2" />
            <path d="M7 2v6m10-6v6M3 11h18" />
          </svg>
        </button>
      </div>
      {message && (
        <span className="field-error" id={id + '-error'}>
          {message}
        </span>
      )}
      {open && !disabled && (
        <div
          className={'date-calendar' + (alignEnd ? ' is-end' : '')}
          id={id + '-calendar'}
          role="dialog"
          aria-label={`${label} calendar`}
        >
          <div className="date-calendar-heading">
            <button
              type="button"
              aria-label="Previous month"
              onClick={() => setMonth(shiftMonth(month, -1))}
            >
              ‹
            </button>
            <strong aria-live="polite">
              {new Date(month + '-01T00:00:00Z').toLocaleDateString('en-GB', {
                month: 'long',
                year: 'numeric',
                timeZone: 'UTC',
              })}
            </strong>
            <button
              type="button"
              aria-label="Next month"
              onClick={() => setMonth(shiftMonth(month, 1))}
            >
              ›
            </button>
          </div>
          <div className="date-calendar-grid">
            {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((day) => (
              <span key={day}>{day}</span>
            ))}
            {calendarDays(month).map((date, i) =>
              date ? (
                <button
                  type="button"
                  key={date}
                  aria-label={formatJobDate(date)}
                  aria-pressed={date === selected}
                  aria-current={date === malaysiaToday() ? 'date' : undefined}
                  disabled={outOfRange(date)}
                  onClick={() => choose(date)}
                >
                  {Number(date.slice(-2))}
                </button>
              ) : (
                <span key={'blank' + i} />
              ),
            )}
          </div>
          {time && (
            <label className="date-calendar-time" htmlFor={id + '-time'}>
              Time (24-hour)
              <input
                id={id + '-time'}
                type="time"
                value={clock}
                onChange={(e) => {
                  if (e.target.value) choose(selected || malaysiaToday(), e.target.value);
                }}
              />
            </label>
          )}
          <div className="date-calendar-footer">
            <button
              type="button"
              disabled={outOfRange(malaysiaToday())}
              onClick={() => choose(malaysiaToday())}
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                input.current?.focus();
              }}
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
