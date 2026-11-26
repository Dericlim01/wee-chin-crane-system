import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../../../shared/api/client';
import { Page, Props, Report } from '../breakdowns.types';
import { status, time } from '../breakdowns.utils';
import { BreakdownEvents } from './BreakdownEvents';
import { caseStage, caseStages } from '../case-stages';
import { DateField } from '../../../shared/forms/DateField';
export function BreakdownDetail({
  report: r,
  permissions,
  onBack,
  onReload,
  onUpdated,
  onAccessError,
  initialAction,
  onActionChange,
  onOpenVehicle,
  backLabel,
  hideActions = false,
}: {
  report: Report;
  permissions: string[];
  onBack: () => void;
  onReload: () => void;
  onUpdated: (r: Report) => void;
  onAccessError: Props['onAccessError'];
  initialAction?: string;
  onActionChange?: (action: string | null, replace?: boolean) => void;
  onOpenVehicle?: (id: string) => void;
  backLabel?: string;
  hideActions?: boolean;
}) {
  const triage = permissions.includes('breakdowns.triage') && !r.vehicleArchivedAt;
  const pending = ['submitted', 'acknowledged'].includes(r.state);
  const canRepair = ['repairs.read', 'vehicles.read', 'vehicles.edit'].every((p) =>
    permissions.includes(p),
  );
  const [action, setLocalAction] = useState(initialAction || '');
  function setAction(value: string) {
    if (onActionChange) onActionChange(value || null, !value);
    else setLocalAction(value);
  }
  const [text, setText] = useState('');
  const [vehicleStatus, setVehicleStatus] = useState('');
  const [workshop, setWorkshop] = useState('');
  const [expected, setExpected] = useState('');
  const [repair, setRepair] = useState('');
  const [choices, setChoices] = useState<
    { id: string; reference: string; problemSummary: string; version: number }[]
  >([]);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (action !== 'link') return;
    let c = false;
    api<Page<(typeof choices)[number]>>(
      `/repairs?state=active&vehicleId=${r.vehicleId}&pageSize=20&page=${page}&search=${encodeURIComponent(search)}`,
    )
      .then((d) => {
        if (!c) {
          setChoices(d.items);
          setTotal(d.total);
        }
      })
      .catch((e) => {
        if (!c) setError(e.message);
      });
    return () => {
      c = true;
    };
  }, [action, search, page, r.vehicleId]);
  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const body = {
        version: r.version,
        ...(action === 'dismiss'
          ? { reason: text }
          : action === 'notes'
            ? { note: text }
            : action === 'link'
              ? { repairId: repair, repairVersion: choices.find((c) => c.id === repair)?.version }
              : action === 'create-repair'
                ? {
                    vehicleVersion: r.vehicleVersion,
                    vehicleStatus,
                    workshop: workshop || null,
                    expectedCompletion: expected || null,
                  }
                : {}),
      };
      onUpdated(await api<Report>(`/breakdowns/${r.id}/${action}`, 'POST', body));
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message +
              (e instanceof ApiError && e.fields.length
                ? ' ' + e.fields.map((f) => `${f.field}: ${f.message}`).join('; ')
                : '')
          : 'Unable to save.',
      );
      if (e instanceof ApiError && [401, 403].includes(e.status)) onAccessError(e);
    } finally {
      setBusy(false);
    }
  }
  const unavailable =
    !!initialAction &&
    (!triage ||
      (['dismiss', 'create-repair', 'link'].includes(initialAction) && !pending) ||
      (initialAction === 'acknowledge' && r.state !== 'submitted') ||
      (['create-repair', 'link'].includes(initialAction) &&
        (!canRepair ||
          !permissions.includes(initialAction === 'link' ? 'repairs.edit' : 'repairs.create'))));
  if (unavailable)
    return (
      <section className="panel" role="alert">
        This action is not available for the current report.
        <button onClick={() => onActionChange?.(null, true)}>Back to case</button>
      </section>
    );
  return (
    <section className="panel maintenance-detail">
      <button onClick={onBack}>← {backLabel || 'Back to cases'}</button>
      <h2>
        {r.reference} · {r.problemSummary}
      </h2>
      <p>
        {r.registrationNumber || 'Registration not recorded'} · Vehicle status:{' '}
        {status[r.vehicleStatus]}
      </p>
      <p className={'notice case-stage-' + caseStage(r)}>
        <strong>{caseStages[caseStage(r)]}</strong>
        {pending ? ' · Breakdown awaiting review' : ''}
      </p>
      <p className="help">The original report stays in this case as repair work progresses.</p>
      <dl className="maintenance-facts">
        <div>
          <dt>Site / location</dt>
          <dd>{r.site || 'GPS location provided'}</dd>
        </div>
        <div>
          <dt>Occurred · Malaysia time</dt>
          <dd>{time(r.occurredAt)}</dd>
        </div>
        <div>
          <dt>Submitted · Malaysia time</dt>
          <dd>{time(r.submittedAt)}</dd>
        </div>
        <div>
          <dt>Reporter</dt>
          <dd>
            {r.actorType === 'guest'
              ? 'Guest (individual unknown)'
              : r.reporterName || 'Authenticated account'}
          </dd>
        </div>
        {r.selfReportedContact && (
          <div>
            <dt>Self-reported name/contact · unverified</dt>
            <dd>{r.selfReportedContact}</dd>
          </div>
        )}
        <div>
          <dt>Coordinates</dt>
          <dd>{r.latitude === null ? 'Not supplied' : `${r.latitude}, ${r.longitude}`}</dd>
        </div>
        <div>
          <dt>Acknowledged</dt>
          <dd>{r.acknowledgedAt ? time(r.acknowledgedAt) : 'Not yet'}</dd>
        </div>
      </dl>
      <h3>Original breakdown report</h3>
      <p className="maintenance-text">{r.details || 'No additional details.'}</p>
      {onOpenVehicle && permissions.includes('vehicles.read') && (
        <button onClick={() => onOpenVehicle(r.vehicleId)}>
          {r.repairState === 'completed' && permissions.includes('vehicles.edit')
            ? 'Review vehicle availability'
            : 'View vehicle'}
        </button>
      )}

      {r.dismissalReason && <p>Dismissal reason: {r.dismissalReason}</p>}
      {r.vehicleArchivedAt && <p>Archived vehicle · triage and clarification are restricted.</p>}
      <div className="actions">
        {triage && !hideActions && !action && (
          <>
            {r.state === 'submitted' && (
              <button onClick={() => setAction('acknowledge')}>Acknowledge report</button>
            )}
            {pending && (
              <>
                <button onClick={() => setAction('dismiss')}>Dismiss report</button>
                {canRepair && permissions.includes('repairs.create') && (
                  <button onClick={() => setAction('create-repair')}>Arrange repair</button>
                )}
                {canRepair && permissions.includes('repairs.edit') && (
                  <button onClick={() => setAction('link')}>Link active repair</button>
                )}
              </>
            )}
            <button onClick={() => setAction('notes')}>Add clarification</button>
          </>
        )}
      </div>
      {error && (
        <p className="notice error" role="alert">
          {error} Entered values are preserved.{' '}
          <button onClick={onReload}>Reload report (discards unsaved values)</button>
        </p>
      )}
      {action && (
        <form className="notice" onSubmit={(e) => void save(e)}>
          <h3>
            {action === 'acknowledge'
              ? 'Acknowledge without resolving'
              : action === 'create-repair'
                ? 'Arrange repair for this breakdown'
                : action === 'link'
                  ? 'Link active same-vehicle repair'
                  : action === 'notes'
                    ? 'Append clarification'
                    : 'Dismiss with a reason'}
          </h3>
          {['dismiss', 'notes'].includes(action) && (
            <label>
              {action === 'dismiss'
                ? 'Dismissal reason (required)'
                : 'Clarification note (required)'}
              <textarea
                required
                maxLength={2000}
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            </label>
          )}
          {action === 'create-repair' && (
            <>
              <label>
                Explicit operational status
                <select
                  required
                  value={vehicleStatus}
                  onChange={(e) => setVehicleStatus(e.target.value)}
                >
                  <option value="">Choose after checking vehicle</option>
                  <option value="under_repair">Under repair</option>
                  <option value="out_of_service">Out of service</option>
                </select>
              </label>
              <label>
                Workshop (optional)
                <input
                  maxLength={200}
                  value={workshop}
                  onChange={(e) => setWorkshop(e.target.value)}
                />
              </label>
              <DateField
                label="Expected completion (estimate, optional)"
                value={expected}
                onChange={setExpected}
              />
            </>
          )}
          {action === 'link' && (
            <>
              <label>
                Search active repair
                <input
                  maxLength={100}
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                />
              </label>
              <label>
                Same-vehicle repair
                <select required value={repair} onChange={(e) => setRepair(e.target.value)}>
                  <option value="">Select repair</option>
                  {choices.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.reference} · {c.problemSummary}
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" disabled={page === 1} onClick={() => setPage((p) => p - 1)}>
                Previous repair choices
              </button>
              <button
                type="button"
                disabled={page * 20 >= total}
                onClick={() => setPage((p) => p + 1)}
              >
                Next repair choices
              </button>
            </>
          )}
          <div className="actions">
            <button className="primary" disabled={busy}>
              Save case action
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setAction('');
                setError('');
              }}
            >
              Cancel action
            </button>
          </div>
        </form>
      )}
      <BreakdownEvents
        key={'n' + r.version}
        id={r.id}
        history={false}
        onAccessError={onAccessError}
      />
      {permissions.includes('breakdowns.history') && (
        <BreakdownEvents key={'h' + r.version} id={r.id} history onAccessError={onAccessError} />
      )}
    </section>
  );
}
