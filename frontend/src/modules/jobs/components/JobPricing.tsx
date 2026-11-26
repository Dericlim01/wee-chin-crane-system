import { Fragment, useEffect, useMemo, useState } from 'react';
import { api, ApiError } from '../../../shared/api/client';
import { Icon } from '../../../shared/ui/Icon';
import '../job-pricing.css';

type Quotation = {
  dailyRate: number | null;
  otRate: number | null;
  reference: string;
  notes: string;
  version: number;
};
type Day = {
  date: string;
  dayRate: number;
  ownRate: boolean;
  deduction: number;
  deductionReason: string;
  otHours: number;
  otRate: number;
  ownOtRate: boolean;
  otAmount: number;
  total: number;
  notes: string;
  changed: boolean;
};
type Pricing = {
  currency: string;
  editable: boolean;
  cancelled: boolean;
  datesKnown: boolean;
  truncated: boolean;
  quotation: Quotation;
  days: Day[];
  totals: { days: number; base: number; deductions: number; ot: number; total: number };
};

// "RM" and the amount are joined by a non-breaking space so they never wrap apart.
const rm = (value: number | null | undefined) =>
  value === null || value === undefined
    ? '—'
    : 'RM\u00a0' +
      value.toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dayLabel = (date: string) =>
  new Date(date + 'T00:00:00Z').toLocaleDateString('en-GB', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  });
const monthLabel = (month: string) =>
  new Date(month + '-01T00:00:00Z').toLocaleDateString('en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
/** Text box value → number, or null when blank. */
const parse = (text: string) => (text.trim() === '' ? null : Number(text));
const text = (value: number | null) => (value === null ? '' : String(value));

function errorText(e: unknown) {
  if (e instanceof ApiError && e.fields.length)
    return e.message + ' ' + e.fields.map((f) => f.message).join(' ');
  return e instanceof Error ? e.message : 'Unable to save prices.';
}

/** Quotation and per-day charges for one job (needs jobs.prices.read). */
export function JobPricing({
  jobId,
  jobVersion,
  onAccessError,
}: {
  jobId: string;
  /** Reload prices whenever the job changes (dates decide which days are listed). */
  jobVersion?: number;
  onAccessError: (e: ApiError) => void;
}) {
  const [data, setData] = useState<Pricing | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [editingQuote, setEditingQuote] = useState(false);
  const [quote, setQuote] = useState({ dailyRate: '', otRate: '', reference: '', notes: '' });
  const [editingDay, setEditingDay] = useState<string | null>(null);
  const [day, setDay] = useState({
    dayRate: '',
    deduction: '',
    deductionReason: '',
    otHours: '',
    otRate: '',
    notes: '',
  });
  const [month, setMonth] = useState('all');

  useEffect(() => {
    let cancelled = false;
    setError('');
    api<Pricing>(`/jobs/${jobId}/pricing`)
      .then((r) => {
        if (!cancelled) setData(r);
      })
      .catch((e) => {
        if (cancelled) return;
        setError(errorText(e));
        if (e instanceof ApiError && [401, 403].includes(e.status)) onAccessError(e);
      });
    return () => {
      cancelled = true;
    };
  }, [jobId, jobVersion, revision]);

  const months = useMemo(
    () => [...new Set((data?.days ?? []).map((d) => d.date.slice(0, 7)))],
    [data],
  );
  const shown = (data?.days ?? []).filter((d) => month === 'all' || d.date.startsWith(month));

  async function save(path: string, method: string, body?: unknown) {
    setBusy(true);
    setError('');
    try {
      setData(await api<Pricing>(`/jobs/${jobId}/pricing${path}`, method, body));
      return true;
    } catch (e) {
      setError(errorText(e));
      if (e instanceof ApiError && [401, 403].includes(e.status)) onAccessError(e);
      return false;
    } finally {
      setBusy(false);
    }
  }

  function startQuote() {
    if (!data) return;
    setQuote({
      dailyRate: text(data.quotation.dailyRate),
      otRate: text(data.quotation.otRate),
      reference: data.quotation.reference,
      notes: data.quotation.notes,
    });
    setEditingQuote(true);
  }
  async function saveQuote() {
    if (!data) return;
    const ok = await save('/quotation', 'PUT', {
      dailyRate: parse(quote.dailyRate),
      otRate: parse(quote.otRate),
      reference: quote.reference,
      notes: quote.notes,
      version: data.quotation.version,
    });
    if (ok) setEditingQuote(false);
  }
  function startDay(d: Day) {
    setDay({
      dayRate: d.ownRate ? String(d.dayRate) : '',
      deduction: d.deduction ? String(d.deduction) : '',
      deductionReason: d.deductionReason,
      otHours: d.otHours ? String(d.otHours) : '',
      otRate: d.ownOtRate ? String(d.otRate) : '',
      notes: d.notes,
    });
    setEditingDay(d.date);
  }
  async function saveDay(date: string) {
    const ok = await save(`/days/${date}`, 'PUT', {
      dayRate: parse(day.dayRate),
      deduction: parse(day.deduction) ?? 0,
      deductionReason: day.deductionReason,
      otHours: parse(day.otHours) ?? 0,
      otRate: parse(day.otRate),
      notes: day.notes,
    });
    if (ok) setEditingDay(null);
  }
  async function resetDay(date: string) {
    const ok = await save(`/days/${date}`, 'DELETE');
    if (ok) setEditingDay(null);
  }

  const q = data?.quotation;
  return (
    <section className="panel job-pricing" aria-label="Job pricing" aria-busy={busy}>
      <div className="job-pricing-head">
        <span className="job-pricing-icon">
          <Icon name="document" size={26} />
        </span>
        <div>
          <h2>Pricing</h2>
          <p>
            Each day is charged at the quoted daily rate. Change any day for a different price, a
            deduction (for example crane down or team late) or overtime.
          </p>
        </div>
        <button onClick={() => setRevision((n) => n + 1)} aria-label="Refresh pricing">
          <Icon name="refresh" size={18} /> Refresh
        </button>
      </div>
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      {!data ? (
        !error && <p role="status">Loading pricing…</p>
      ) : (
        <>
          {data.cancelled && (
            <p className="notice">This job is cancelled. Its prices are kept but cannot change.</p>
          )}
          <div className="job-quotation">
            <div className="job-quotation-title">
              <h3>Quotation</h3>
              {data.editable && !editingQuote && (
                <button onClick={startQuote}>
                  <Icon name="tool" size={16} /> {q?.version ? 'Edit quotation' : 'Add quotation'}
                </button>
              )}
            </div>
            {editingQuote ? (
              <form
                className="job-quotation-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  void saveQuote();
                }}
              >
                <label>
                  Daily rate (RM)
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    value={quote.dailyRate}
                    onChange={(e) => setQuote({ ...quote, dailyRate: e.target.value })}
                  />
                </label>
                <label>
                  OT rate per hour (RM)
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    value={quote.otRate}
                    onChange={(e) => setQuote({ ...quote, otRate: e.target.value })}
                  />
                </label>
                <label>
                  Quotation reference (optional)
                  <input
                    maxLength={100}
                    value={quote.reference}
                    onChange={(e) => setQuote({ ...quote, reference: e.target.value })}
                  />
                </label>
                <label className="job-pricing-wide">
                  Notes (optional)
                  <textarea
                    maxLength={1000}
                    value={quote.notes}
                    onChange={(e) => setQuote({ ...quote, notes: e.target.value })}
                  />
                </label>
                <div className="job-pricing-actions">
                  <button className="primary" disabled={busy}>
                    Save quotation
                  </button>
                  <button type="button" disabled={busy} onClick={() => setEditingQuote(false)}>
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <dl className="job-quotation-facts">
                <div>
                  <dt>Daily rate</dt>
                  <dd>{rm(q?.dailyRate)}</dd>
                </div>
                <div>
                  <dt>OT rate per hour</dt>
                  <dd>{rm(q?.otRate)}</dd>
                </div>
                <div>
                  <dt>Quotation reference</dt>
                  <dd>{q?.reference || 'Not recorded'}</dd>
                </div>
                {q?.notes && (
                  <div className="job-pricing-wide">
                    <dt>Notes</dt>
                    <dd>{q.notes}</dd>
                  </div>
                )}
              </dl>
            )}
          </div>

          <div className="job-pricing-totals" aria-label="Price totals">
            <div>
              <small>Days</small>
              <strong>{data.totals.days}</strong>
            </div>
            <div>
              <small>Day prices</small>
              <strong>{rm(data.totals.base)}</strong>
            </div>
            <div>
              <small>Deductions</small>
              <strong className="is-deduction">
                {data.totals.deductions ? '− ' + rm(data.totals.deductions) : rm(0)}
              </strong>
            </div>
            <div>
              <small>Overtime</small>
              <strong>{rm(data.totals.ot)}</strong>
            </div>
            <div className="job-pricing-grand">
              <small>Total</small>
              <strong>{rm(data.totals.total)}</strong>
            </div>
          </div>

          {!data.datesKnown ? (
            <p className="register-empty">
              Set the job's start and end dates to list its days for pricing.
            </p>
          ) : (
            <>
              <div className="job-pricing-days-head">
                <h3>Daily charges</h3>
                {months.length > 1 && (
                  <label>
                    Month
                    <select value={month} onChange={(e) => setMonth(e.target.value)}>
                      <option value="all">All months</option>
                      {months.map((m) => (
                        <option key={m} value={m}>
                          {monthLabel(m)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
              {data.truncated && (
                <p className="notice">Only the first 400 days of this job are shown.</p>
              )}
              <div className="job-pricing-table" tabIndex={0} aria-label="Daily charges">
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Day price</th>
                      <th>Deduction</th>
                      <th>Overtime</th>
                      <th>Day total</th>
                      <th>Notes</th>
                      {data.editable && <th aria-label="Actions" />}
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((d) => (
                      <Fragment key={d.date}>
                        <tr className={d.changed ? 'is-changed' : undefined}>
                          <td>
                            <strong>{dayLabel(d.date)}</strong>
                            {d.changed && <span className="job-pricing-flag">Changed</span>}
                          </td>
                          <td>
                            {rm(d.dayRate)}
                            {d.ownRate && <small>Own price</small>}
                          </td>
                          <td>
                            {d.deduction ? (
                              <>
                                <span className="is-deduction">− {rm(d.deduction)}</span>
                                <small>{d.deductionReason}</small>
                              </>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td>
                            {d.otHours ? (
                              <>
                                {rm(d.otAmount)}
                                <small>
                                  {d.otHours} h × {rm(d.otRate)}
                                  {d.ownOtRate ? ' (own rate)' : ''}
                                </small>
                              </>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td>
                            <strong>{rm(d.total)}</strong>
                          </td>
                          <td className="job-pricing-notes">{d.notes || '—'}</td>
                          {data.editable && (
                            <td>
                              <button
                                disabled={busy}
                                aria-label={'Edit charges for ' + dayLabel(d.date)}
                                onClick={() =>
                                  editingDay === d.date ? setEditingDay(null) : startDay(d)
                                }
                              >
                                {editingDay === d.date ? 'Close' : 'Edit'}
                              </button>
                            </td>
                          )}
                        </tr>
                        {editingDay === d.date && (
                          <tr className="job-pricing-editor-row">
                            <td colSpan={7}>
                              <form
                                className="job-pricing-editor"
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  void saveDay(d.date);
                                }}
                              >
                                <label>
                                  Day price (RM)
                                  <input
                                    type="number"
                                    inputMode="decimal"
                                    min="0"
                                    step="0.01"
                                    placeholder={
                                      q?.dailyRate !== null && q?.dailyRate !== undefined
                                        ? `Quotation ${q.dailyRate}`
                                        : 'No quoted rate'
                                    }
                                    value={day.dayRate}
                                    onChange={(e) => setDay({ ...day, dayRate: e.target.value })}
                                  />
                                </label>
                                <label>
                                  Deduction (RM)
                                  <input
                                    type="number"
                                    inputMode="decimal"
                                    min="0"
                                    step="0.01"
                                    placeholder="0"
                                    value={day.deduction}
                                    onChange={(e) => setDay({ ...day, deduction: e.target.value })}
                                  />
                                </label>
                                <label className="job-pricing-wide-2">
                                  Deduction reason
                                  <input
                                    maxLength={300}
                                    placeholder="e.g. Crane down from 2 pm, team late"
                                    value={day.deductionReason}
                                    onChange={(e) =>
                                      setDay({ ...day, deductionReason: e.target.value })
                                    }
                                  />
                                </label>
                                <label>
                                  OT hours
                                  <input
                                    type="number"
                                    inputMode="decimal"
                                    min="0"
                                    max="24"
                                    step="0.25"
                                    placeholder="0"
                                    value={day.otHours}
                                    onChange={(e) => setDay({ ...day, otHours: e.target.value })}
                                  />
                                </label>
                                <label>
                                  OT rate per hour (RM)
                                  <input
                                    type="number"
                                    inputMode="decimal"
                                    min="0"
                                    step="0.01"
                                    placeholder={
                                      q?.otRate !== null && q?.otRate !== undefined
                                        ? `Quotation ${q.otRate}`
                                        : 'No quoted rate'
                                    }
                                    value={day.otRate}
                                    onChange={(e) => setDay({ ...day, otRate: e.target.value })}
                                  />
                                </label>
                                <label className="job-pricing-wide-2">
                                  Notes
                                  <input
                                    maxLength={500}
                                    value={day.notes}
                                    onChange={(e) => setDay({ ...day, notes: e.target.value })}
                                  />
                                </label>
                                <p className="help job-pricing-wide">
                                  Leave the day price or OT rate blank to use the quotation.
                                </p>
                                <div className="job-pricing-actions job-pricing-wide">
                                  <button className="primary" disabled={busy}>
                                    Save day
                                  </button>
                                  {d.changed && (
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => void resetDay(d.date)}
                                    >
                                      Reset to quotation
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => setEditingDay(null)}
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </form>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
