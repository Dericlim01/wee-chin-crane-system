import { useEffect, useId, useRef, useState } from 'react';
import { calendarDays, shiftMonth } from '../../shared/forms/dates';

const zone = 'Asia/Kuala_Lumpur';

function malaysiaParts(now: Date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(now)
      .map((part) => [part.type, part.value]),
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}:${parts.second}`,
    shortTime: `${parts.hour}:${parts.minute}`,
  };
}

const label = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Date(date + 'T00:00:00Z').toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' });

/** Malaysia date and live time in the top bar; opens a month calendar. */
export function HeaderClock() {
  const [now, setNow] = useState(() => new Date());
  const [open, setOpen] = useState(false);
  const today = malaysiaParts(now);
  const [month, setMonth] = useState(today.date.slice(0, 7));
  const root = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    // Tick on the second boundary so the seconds never skip.
    let timer = 0;
    const tick = () => {
      setNow(new Date());
      timer = window.setTimeout(tick, 1000 - (Date.now() % 1000));
    };
    timer = window.setTimeout(tick, 1000 - (Date.now() % 1000));
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (root.current && !root.current.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  return (
    <div className="header-clock" ref={root}>
      <button
        type="button"
        className="header-clock-trigger"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={id}
        title="Malaysia time"
        onClick={() => {
          if (!open) setMonth(today.date.slice(0, 7));
          setOpen(!open);
        }}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <rect x="3" y="5" width="18" height="16" rx="2" />
          <path d="M7 2v6m10-6v6M3 11h18" />
        </svg>
        <span className="header-clock-date">
          {label(today.date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
        </span>
        <span className="header-clock-time">{today.time}</span>
      </button>
      {open && (
        <div className="header-clock-panel" id={id} role="dialog" aria-label="Calendar and time">
          <div className="header-clock-now">
            <strong aria-live="off">{today.time}</strong>
            <span>
              {label(today.date, {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              })}
            </span>
            <small>Malaysia time (GMT+8)</small>
          </div>
          <div className="date-calendar-heading header-clock-heading">
            <button
              type="button"
              aria-label="Previous month"
              onClick={() => setMonth(shiftMonth(month, -1))}
            >
              ‹
            </button>
            <strong>{label(month + '-01', { month: 'long', year: 'numeric' })}</strong>
            <button
              type="button"
              aria-label="Next month"
              onClick={() => setMonth(shiftMonth(month, 1))}
            >
              ›
            </button>
          </div>
          <div className="header-clock-grid" role="grid" aria-label="Month">
            {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((day) => (
              <span key={day} className="header-clock-weekday">
                {day}
              </span>
            ))}
            {calendarDays(month).map((date, index) =>
              date ? (
                <span
                  key={date}
                  className="header-clock-day"
                  aria-current={date === today.date ? 'date' : undefined}
                  aria-label={label(date, { day: 'numeric', month: 'long', year: 'numeric' })}
                >
                  {Number(date.slice(-2))}
                </span>
              ) : (
                <span key={'blank' + index} />
              ),
            )}
          </div>
          {month !== today.date.slice(0, 7) && (
            <button
              type="button"
              className="header-clock-today"
              onClick={() => setMonth(today.date.slice(0, 7))}
            >
              Back to today
            </button>
          )}
        </div>
      )}
    </div>
  );
}
