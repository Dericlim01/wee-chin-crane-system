import type { Page, SortDirection, Vehicle, VehicleSort } from '../vehicles.types';
import { date, measurementSummary, registrationLabel } from '../vehicles.utils';
import { Status } from './Status';
import { VehicleIcon } from './VehicleIcon';

const columns: { key: VehicleSort; label: string }[] = [
  { key: 'registrationNumber', label: 'Registration' },
  { key: 'brand', label: 'Brand' },
  { key: 'model', label: 'Model' },
  { key: 'type', label: 'Type / specification' },
  { key: 'operationalStatus', label: 'Operational status' },
  { key: 'updatedAt', label: 'Last updated' },
];

type Props = {
  data: Page<Vehicle>;
  page: number;
  pageSize: number;
  sort: VehicleSort;
  direction: SortDirection;
  filtered: boolean;
  onSort: (column: VehicleSort) => void;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  onOpen: (vehicle: Vehicle) => void;
};

export function VehicleResults({
  data,
  page,
  pageSize,
  sort,
  direction,
  filtered,
  onSort,
  onPageChange,
  onPageSizeChange,
  onOpen,
}: Props) {
  const pageCount = Math.max(1, Math.ceil(data.total / pageSize));

  function sortButton(column: (typeof columns)[number]) {
    const active = sort === column.key;
    const nextDirection = active && direction === 'asc' ? 'descending' : 'ascending';
    return (
      <button
        type="button"
        className="vehicle-sort-button"
        aria-label={`Sort by ${column.label.toLowerCase()} ${nextDirection}`}
        aria-pressed={active}
        onClick={() => onSort(column.key)}
      >
        {column.label}
        <span aria-hidden="true">{active ? (direction === 'asc' ? '↑' : '↓') : '↕'}</span>
      </button>
    );
  }

  return (
    <section className="panel vehicle-register" aria-label="Vehicle results">
      <div className="vehicle-results-toolbar">
        <p className="vehicle-result-count" aria-live="polite" aria-atomic="true">
          {data.total} record{data.total === 1 ? '' : 's'} · Page {page} of {pageCount}
        </p>
        <div className="vehicle-results-controls">
          <label className="vehicle-page-size">
            Records per page
            <select
              value={pageSize}
              onChange={(event) => onPageSizeChange(Number(event.target.value))}
            >
              {[5, 10, 20, 50, 100].map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </label>
          <nav className="actions" aria-label="Vehicle pagination">
            <button type="button" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
              Previous
            </button>
            <button
              type="button"
              disabled={page >= pageCount}
              onClick={() => onPageChange(page + 1)}
            >
              Next
            </button>
          </nav>
        </div>
      </div>

      {data.items.length === 0 ? (
        <div className="empty-state">
          <h3>{data.total ? 'No records on this page' : 'No vehicles found'}</h3>
          <p className="muted">
            {filtered
              ? 'Try another search or clear the filters.'
              : 'Add the first company crane or vehicle to get started.'}
          </p>
          {data.total > 0 && <button onClick={() => onPageChange(1)}>Go to first page</button>}
        </div>
      ) : (
        <>
          <div className="vehicle-table">
            <table>
              <caption className="vehicle-table-caption">
                Click a column heading to sort; click it again to reverse the order.
              </caption>
              <thead>
                <tr>
                  {columns.map((column) => (
                    <th
                      key={column.key}
                      scope="col"
                      aria-sort={
                        sort === column.key
                          ? direction === 'asc'
                            ? 'ascending'
                            : 'descending'
                          : 'none'
                      }
                    >
                      {sortButton(column)}
                    </th>
                  ))}
                  <th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((vehicle) => (
                  <tr key={vehicle.id}>
                    <td>
                      <strong>{registrationLabel(vehicle)}</strong>
                    </td>
                    <td>{vehicle.brand}</td>
                    <td>{vehicle.model}</td>
                    <td>
                      <div className="vehicle-type-cell">
                        <VehicleIcon name="vehicle" />
                        <div>
                          {vehicle.typeName ?? vehicle.type}
                          {vehicle.variant && (
                            <small>
                              {vehicle.variantLabel || 'Subtype'}: {vehicle.variant}
                            </small>
                          )}
                          <small>{measurementSummary(vehicle)}</small>
                        </div>
                      </div>
                    </td>
                    <td>
                      <Status vehicle={vehicle} />
                    </td>
                    <td>{date(vehicle.updatedAt)}</td>
                    <td>
                      <button
                        aria-label={`View ${registrationLabel(vehicle)}`}
                        onClick={() => onOpen(vehicle)}
                      >
                        <VehicleIcon name="eye" />
                        View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="vehicle-mobile-list">
            <div className="vehicle-mobile-sort" role="group" aria-label="Sort vehicle results">
              <span>Sort columns</span>
              {columns.map((column) => (
                <div key={column.key}>{sortButton(column)}</div>
              ))}
            </div>
            {data.items.map((vehicle) => (
              <article key={vehicle.id}>
                <div className="actions">
                  <strong>{registrationLabel(vehicle)}</strong>
                  <Status vehicle={vehicle} />
                </div>
                <h3>
                  {vehicle.brand} {vehicle.model}
                </h3>
                <p>
                  {vehicle.typeName ?? vehicle.type}
                  {vehicle.variant ? ` · ${vehicle.variant}` : ''}
                  {(vehicle.hasLiftingCapacity ?? false) ? ` · ${measurementSummary(vehicle)}` : ''}
                </p>
                <p>Last updated {date(vehicle.updatedAt)}</p>
                <button
                  aria-label={`Open ${registrationLabel(vehicle)}`}
                  onClick={() => onOpen(vehicle)}
                >
                  <VehicleIcon name="eye" />
                  View record →
                </button>
              </article>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
