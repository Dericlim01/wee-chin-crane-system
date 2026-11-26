import { useEffect, useState } from 'react';
import { ApiError, api } from '../../shared/api/client';
import { Repairs } from '../repairs';
import { BreakdownDetail } from './components/BreakdownDetail';
import { BreakdownForm } from './components/BreakdownForm';
import { BreakdownCaseRegister } from './components/BreakdownCaseRegister';
import { ReportedRepairProgress } from './components/ReportedRepairProgress';
import type { Props, Report } from './breakdowns.types';
import './breakdown-cases.css';
import { canViewOfficeRepairCases } from '../../shared/access/case-access';

export function Breakdowns({
  permissions,
  authenticated,
  role = 'guest',
  onAccessError,
  vehicleId,
  initialReportId,
  onNavigate,
  routeCreate,
  routeAction,
  onBack,
  backLabel,
  onOpenVehicle,
  onOpenRepair,
}: Props) {
  const viewReport =
    permissions.includes('breakdowns.all') ||
    (authenticated && permissions.includes('breakdowns.own'));
  const viewRepair = canViewOfficeRepairCases(role, authenticated, permissions);
  const [record, setRecord] = useState<Report | null>(null),
    [error, setError] = useState(''),
    [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!initialReportId || !viewReport) return;
    let cancelled = false;
    setError('');
    setRecord(null);
    api<Report>('/breakdowns/' + initialReportId)
      .then((r) => {
        if (!cancelled) setRecord(r);
      })
      .catch((e) => {
        if (!cancelled) {
          setError(e.message);
          if (e instanceof ApiError && [401, 403].includes(e.status)) onAccessError(e);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [initialReportId, viewReport, revision]);
  const back = () => (onBack ? onBack() : onNavigate?.({}));
  if (routeCreate)
    return (
      <BreakdownForm
        vehicleId={vehicleId}
        authenticated={authenticated}
        onAccessError={onAccessError}
        onCancel={back}
        onSubmitted={(r) =>
          onNavigate?.(viewReport ? { id: r.id } : { receipt: r.reference }, true)
        }
      />
    );
  if (initialReportId && !record)
    return (
      <section className="panel">
        <button onClick={back}>← {backLabel || 'Back to cases'}</button>
        {error ? (
          <p role="alert">
            {error} <button onClick={() => setRevision((n) => n + 1)}>Retry case</button>
          </p>
        ) : (
          <p role="status">Loading breakdown & repair case…</p>
        )}
      </section>
    );
  if (record) {
    const repairAction = routeAction?.startsWith('repair/') ? routeAction.slice(7) : undefined;
    return (
      <div className="breakdown-case-page">
        <BreakdownDetail
          key={record.id + ':' + record.version}
          report={record}
          permissions={permissions}
          initialAction={repairAction ? undefined : routeAction}
          hideActions={!!repairAction}
          onActionChange={
            onNavigate
              ? (action, replace) =>
                  onNavigate({ id: record.id, action: action || undefined }, replace)
              : undefined
          }
          onOpenVehicle={onOpenVehicle}
          backLabel={backLabel || 'Back to cases'}
          onAccessError={onAccessError}
          onReload={() => setRevision((n) => n + 1)}
          onUpdated={(r) => {
            setRecord(r);
            if (onNavigate && routeAction) onNavigate({ id: r.id }, true);
          }}
          onBack={back}
        />
        {record.repairId ? (
          viewRepair ? (
            <Repairs
              key={record.repairId + ':' + (repairAction || 'detail')}
              embedded
              initialRecordId={record.repairId}
              routeAction={repairAction}
              permissions={permissions}
              onAccessError={onAccessError}
              onOpenVehicle={onOpenVehicle}
              onNavigate={(target, replace) =>
                onNavigate?.(
                  { id: record.id, action: target.action ? 'repair/' + target.action : undefined },
                  replace,
                )
              }
              onBack={() => onNavigate?.({ id: record.id }, true)}
              backLabel="Back to case"
            />
          ) : (
            <ReportedRepairProgress reportId={record.id} onAccessError={onAccessError} />
          )
        ) : (
          !routeAction && (
            <section className="panel">
              <h2>Repair progress</h2>
              <p>The breakdown has been recorded. The office can arrange repair from this case.</p>
            </section>
          )
        )}
        {repairAction && !record.repairId && (
          <section className="panel" role="alert">
            This case has no repair record yet.{' '}
            <button onClick={() => onNavigate?.({ id: record.id }, true)}>Back to case</button>
          </section>
        )}
      </div>
    );
  }
  const value = new URLSearchParams(window.location.search).get('receipt');
  const receipt = value && /^[A-Za-z0-9-]{1,80}$/.test(value) ? value : null;
  return (
    <BreakdownCaseRegister
      role={role}
      permissions={permissions}
      authenticated={authenticated}
      onAccessError={onAccessError}
      receipt={receipt}
      onCreate={() => onNavigate?.({ create: true, vehicleId })}
      onOpen={(row) =>
        row.source === 'repair' ? onOpenRepair?.(row.id) : onNavigate?.({ id: row.id })
      }
    />
  );
}
