import type { StaffMember, StaffPage, StaffQuery, StaffSort } from '../staff.types';
import { StaffIcon } from './StaffIcon';
const columns: { key: StaffSort; label: string }[] = [
  { key: 'displayName', label: 'Name' },
  { key: 'code', label: 'Staff code' },
  { key: 'role', label: 'Role' },
  { key: 'username', label: 'Username' },
  { key: 'active', label: 'Status' },
  { key: 'login', label: 'Sign-in access' },
];
export function StaffTable({
  data,
  query,
  onQuery,
  onEdit,
  canEdit,
  loading,
}: {
  data: StaffPage;
  query: StaffQuery;
  onQuery: (changes: Partial<StaffQuery>) => void;
  onEdit: (member: StaffMember) => void;
  canEdit: (member: StaffMember) => boolean;
  loading: boolean;
}) {
  const pages = Math.max(1, Math.ceil(data.total / query.pageSize));
  return (
    <div className="staff-register" aria-label="Staff results" aria-busy={loading}>
      {loading && (
        <p role="status" className="help">
          Updating staff…
        </p>
      )}
      <div className="register-pagination staff-pagination">
        <p aria-live="polite" aria-atomic="true">
          <StaffIcon name="list" />
          {data.total} record{data.total === 1 ? '' : 's'} · Page {query.page} of {pages}
        </p>
        <div className="register-pagination-controls">
          <label>
            Records per page
            <select
              value={query.pageSize}
              disabled={loading}
              onChange={(e) => onQuery({ pageSize: Number(e.target.value), page: 1 })}
            >
              {[5, 10, 20, 50, 100].map((size) => (
                <option key={size}>{size}</option>
              ))}
            </select>
          </label>
          <nav className="register-pagination-controls" aria-label="Staff pagination">
            <button
              disabled={loading || query.page <= 1}
              onClick={() => onQuery({ page: query.page - 1 })}
            >
              <StaffIcon name="previous" />
              Previous
            </button>
            <button
              disabled={loading || query.page >= pages}
              onClick={() => onQuery({ page: query.page + 1 })}
            >
              Next
              <StaffIcon name="next" />
            </button>
          </nav>
        </div>
      </div>
      <div className="staff-table-scroll" tabIndex={0} aria-label="Scrollable staff table">
        <table>
          <caption className="sr-only">
            Click a column heading to sort; click again to reverse the order.
          </caption>
          <thead>
            <tr>
              {columns.map((column) => (
                <th
                  key={column.key}
                  scope="col"
                  aria-sort={
                    query.sort === column.key
                      ? query.direction === 'asc'
                        ? 'ascending'
                        : 'descending'
                      : 'none'
                  }
                >
                  <button
                    className="staff-sort-button"
                    aria-label={`Sort by ${column.label.toLowerCase()} ${query.sort === column.key && query.direction === 'asc' ? 'descending' : 'ascending'}`}
                    onClick={() =>
                      onQuery({
                        sort: column.key,
                        direction:
                          query.sort === column.key && query.direction === 'asc' ? 'desc' : 'asc',
                        page: 1,
                      })
                    }
                  >
                    {column.label}
                    <span aria-hidden="true">
                      {query.sort === column.key ? (query.direction === 'asc' ? '↑' : '↓') : '↕'}
                    </span>
                  </button>
                </th>
              ))}
              <th scope="col">Action</th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((member) => (
              <tr key={member.id}>
                <td>
                  <div className="staff-name-cell">
                    <span className="staff-person-icon">
                      <StaffIcon name="user" />
                    </span>
                    <strong>{member.displayName}</strong>
                  </div>
                </td>
                <td>{member.code || '—'}</td>
                <td>{member.role}</td>
                <td>{member.username || '—'}</td>
                <td>
                  <span className={`staff-status ${member.active ? 'is-active' : 'is-inactive'}`}>
                    <span className="staff-status-dot" aria-hidden="true" />
                    {member.active ? 'Active' : 'Inactive'}
                  </span>
                </td>
                <td>
                  <span
                    className={`staff-login ${member.loginActive ? 'is-enabled' : 'is-disabled'}`}
                  >
                    <StaffIcon name={member.loginActive ? 'check' : 'close'} />
                    {!member.accountId
                      ? 'Not enabled'
                      : member.loginActive
                        ? 'Enabled'
                        : 'Disabled'}
                  </span>
                </td>
                <td>
                  <button
                    disabled={!canEdit(member) || loading}
                    aria-label={`Edit ${member.displayName}`}
                    onClick={() => onEdit(member)}
                  >
                    <StaffIcon name="edit" />
                    Edit
                  </button>
                </td>
              </tr>
            ))}
            {!data.items.length && (
              <tr>
                <td colSpan={7} className="staff-empty">
                  {loading
                    ? 'Loading staff…'
                    : 'No staff found. Try another search or clear the filters.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
