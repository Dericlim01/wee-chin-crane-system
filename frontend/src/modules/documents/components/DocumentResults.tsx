import type { DocumentSort, OverviewRow, Page, SortDirection } from '../documents.types';
import { calendarLabel } from '../documents.utils';
import { Indicator } from './Indicator';
import { DocumentIcon } from './DocumentIcon';

const columns: { key: DocumentSort; label: string }[] = [
  { key: 'registrationNumber', label: 'Registration' },
  { key: 'brand', label: 'Brand' },
  { key: 'model', label: 'Model' },
  { key: 'typeName', label: 'Document type' },
  { key: 'documentNumber', label: 'Document number' },
  { key: 'expiryDate', label: 'Expiry date' },
  { key: 'status', label: 'Date status' },
];

type Props = {
  data: Page<OverviewRow>;
  sort: DocumentSort;
  direction: SortDirection;
  onSort: (column: DocumentSort) => void;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  onOpenDocument: (vehicleId: string, typeCode: string) => void;
};

export function DocumentResults({
  data,
  sort,
  direction,
  onSort,
  onPageChange,
  onPageSizeChange,
  onOpenDocument,
}: Props) {
  const pageCount = Math.max(1, Math.ceil(data.total / data.pageSize));
  const registration = (row: OverviewRow) => row.registrationNumber || 'Registration not recorded';
  const openButton = (row: OverviewRow) => (
    <button
      type="button"
      aria-label={`Open ${registration(row)} ${row.typeName} documents`}
      onClick={() => onOpenDocument(row.vehicleId, row.typeCode)}
    >
      <DocumentIcon name="open" />
      Open
    </button>
  );
  function sortButton(column: (typeof columns)[number]) {
    const active = sort === column.key;
    return (
      <button
        type="button"
        className="document-sort-button"
        aria-pressed={active}
        aria-label={`Sort by ${column.label.toLowerCase()} ${active && direction === 'asc' ? 'descending' : 'ascending'}`}
        onClick={() => onSort(column.key)}
      >
        {column.label}
        <span aria-hidden="true">{active ? (direction === 'asc' ? '↑' : '↓') : '↕'}</span>
      </button>
    );
  }
  return (
    <section className="panel document-register" aria-label="Document results">
      <div className="document-results-toolbar">
        <p className="document-result-count" aria-live="polite" aria-atomic="true">
          {data.total} record{data.total === 1 ? '' : 's'} · Page {data.page} of {pageCount}
        </p>
        <div className="document-results-controls">
          <label className="document-page-size">
            Records per page
            <select
              value={data.pageSize}
              onChange={(event) => onPageSizeChange(Number(event.target.value))}
            >
              {[5, 10, 20, 50, 100].map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </label>
          <nav className="actions" aria-label="Document pagination">
            <button
              type="button"
              disabled={data.page <= 1}
              onClick={() => onPageChange(data.page - 1)}
            >
              Previous
            </button>
            <button
              type="button"
              disabled={data.page >= pageCount}
              onClick={() => onPageChange(data.page + 1)}
            >
              Next
            </button>
          </nav>
        </div>
      </div>
      {data.items.length === 0 ? (
        <div className="empty-state">
          <h3>No matching documents</h3>
          <p>
            Missing required documents appear here too. Try clearing the filters or add a vehicle.
          </p>
        </div>
      ) : (
        <>
          <div className="document-table">
            <table>
              <caption>
                Click a column heading to sort; click again to reverse. Date status sorts by
                urgency.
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
                {data.items.map((row) => (
                  <tr key={`${row.vehicleId}-${row.typeCode}`}>
                    <td>
                      <span className="document-registration">
                        <span className="document-registration-icon">
                          <DocumentIcon name="vehicle" />
                        </span>
                        <strong>{registration(row)}</strong>
                      </span>
                      {row.archivedAt && <small>Archived vehicle</small>}
                    </td>
                    <td>{row.brand}</td>
                    <td>{row.model}</td>
                    <td>
                      <span className="document-type-name">
                        <DocumentIcon name="document" />
                        {row.typeName}
                      </span>
                    </td>
                    <td>{row.documentNumber ?? 'Not recorded'}</td>
                    <td>{calendarLabel(row.expiryDate)}</td>
                    <td>
                      <Indicator status={row.status} showIcon warningIcon="alert" />
                    </td>
                    <td>{openButton(row)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="document-mobile-list">
            <div className="document-mobile-sort" role="group" aria-label="Sort document results">
              <span>Sort columns</span>
              {columns.map((column) => (
                <div key={column.key}>{sortButton(column)}</div>
              ))}
            </div>
            {data.items.map((row) => (
              <article key={`${row.vehicleId}-${row.typeCode}`}>
                <div className="actions">
                  <strong>{registration(row)}</strong>
                  <Indicator status={row.status} showIcon warningIcon="alert" />
                </div>
                {row.archivedAt && <small>Archived vehicle</small>}
                <h3>{row.typeName}</h3>
                <p>
                  {row.brand} {row.model}
                </p>
                <p>
                  {row.documentNumber ?? 'Number not recorded'} · Expiry:{' '}
                  {calendarLabel(row.expiryDate)}
                </p>
                {openButton(row)}
              </article>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
