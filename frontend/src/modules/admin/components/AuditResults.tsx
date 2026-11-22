import { Fragment, useId, useState } from 'react';
import type { Audit, AuditQuery, AuditSort } from '../audit.types';
import { actionLabel, actionStyle, actorLabel, auditDateFormat } from '../audit.utils';
import { AuditIcon } from './AuditIcon';
import { AuditDetails } from './AuditDetails';

const columns: { key: AuditSort; label: string }[] = [
  { key: 'createdAt', label: 'Date and time' },
  { key: 'actor', label: 'Account' },
  { key: 'action', label: 'Action' },
  { key: 'target', label: 'Target' },
];
export function AuditResults({
  items,
  query,
  loading,
  onSort,
}: {
  items: Audit[];
  query: AuditQuery;
  loading: boolean;
  onSort: (sort: AuditSort) => void;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const id = useId();
  function sortButton(column: (typeof columns)[number]) {
    const active = query.sort === column.key;
    return (
      <button
        type="button"
        className="audit-sort-button"
        disabled={loading}
        aria-pressed={active}
        aria-label={`Sort by ${column.label.toLowerCase()} ${active && query.direction === 'asc' ? 'descending' : 'ascending'}`}
        onClick={() => onSort(column.key)}
      >
        {column.label}
        <span aria-hidden="true">{active ? (query.direction === 'asc' ? '↑' : '↓') : '↕'}</span>
      </button>
    );
  }
  function badge(entry: Audit) {
    const style = actionStyle(entry.action);
    return (
      <span className={`audit-action-badge audit-tone-${style.tone}`} title={entry.action}>
        <AuditIcon name={style.icon} />
        {actionLabel(entry.action, entry.details)}
      </span>
    );
  }
  function detailsButton(entry: Audit, surface: string) {
    return (
      <button
        type="button"
        className="audit-details-button"
        aria-expanded={openId === entry.id}
        aria-controls={`${id}-${surface}-${entry.id}`}
        onClick={() => setOpenId((value) => (value === entry.id ? null : entry.id))}
      >
        <AuditIcon name="next" />
        {openId === entry.id ? 'Hide details' : 'Change details'}
      </button>
    );
  }
  return (
    <>
      <div className="audit-table">
        <table>
          <caption>Click a column heading to sort; click it again to reverse the order.</caption>
          <thead>
            <tr>
              <th scope="col" className="audit-icon-column">
                <span className="audit-sr-only">Activity</span>
              </th>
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
                  {sortButton(column)}
                </th>
              ))}
              <th scope="col">Details</th>
            </tr>
          </thead>
          <tbody>
            {items.map((entry) => (
              <Fragment key={entry.id}>
                <tr className={openId === entry.id ? 'is-open' : ''}>
                  <td className="audit-icon-column">
                    <span className="audit-row-icon">
                      <AuditIcon name={actionStyle(entry.action).icon} />
                    </span>
                  </td>
                  <td>
                    <time dateTime={entry.created_at}>
                      {auditDateFormat.format(new Date(entry.created_at))}
                    </time>
                  </td>
                  <td>
                    <span className="audit-account">{actorLabel(entry)}</span>
                  </td>
                  <td>{badge(entry)}</td>
                  <td className="audit-target">{entry.target ?? '—'}</td>
                  <td>{detailsButton(entry, 'table')}</td>
                </tr>
                {openId === entry.id && (
                  <tr className="audit-expanded-row">
                    <td colSpan={6} id={`${id}-table-${entry.id}`}>
                      <AuditDetails entry={entry} />
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <div className="audit-mobile-list">
        <div className="audit-mobile-sort" role="group" aria-label="Sort audit activity">
          <span>Sort columns</span>
          {columns.map((column) => (
            <div key={column.key}>{sortButton(column)}</div>
          ))}
        </div>
        {items.map((entry) => (
          <article key={entry.id}>
            <div className="audit-mobile-heading">
              <span className="audit-row-icon">
                <AuditIcon name={actionStyle(entry.action).icon} />
              </span>
              <div>
                <time dateTime={entry.created_at}>
                  {auditDateFormat.format(new Date(entry.created_at))}
                </time>
                <h3>{badge(entry)}</h3>
              </div>
            </div>
            <p>
              <span className="audit-account">{actorLabel(entry)}</span>
            </p>
            <p className="audit-target">Target: {entry.target ?? '—'}</p>
            {detailsButton(entry, 'mobile')}
            {openId === entry.id && (
              <div id={`${id}-mobile-${entry.id}`}>
                <AuditDetails entry={entry} />
              </div>
            )}
          </article>
        ))}
      </div>
    </>
  );
}
