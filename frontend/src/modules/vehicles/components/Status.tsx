import { Vehicle } from '../vehicles.types';
import { statuses } from '../vehicles.utils';

export function Status({ vehicle }: { vehicle: Vehicle }) {
  return (
    <>
      <span className={`pill status-${vehicle.operationalStatus}`}>
        {statuses[vehicle.operationalStatus]}
      </span>
      {vehicle.pendingBreakdowns > 0 && (
        <span className="pill inactive">
          Breakdown awaiting review · {vehicle.pendingBreakdowns}
        </span>
      )}
      {vehicle.archivedAt && <span className="pill inactive">Archived</span>}
    </>
  );
}
