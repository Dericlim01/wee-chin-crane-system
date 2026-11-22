import type { Audit } from '../audit.types';
import { auditChanges, auditFieldLabel, auditValue } from '../audit.utils';

export function AuditDetails({ entry }: { entry: Audit }) {
  const changes = auditChanges(entry);
  const metadata = Object.entries(entry.details ?? {}).filter(
    ([key]) => !['changes', 'before', 'after'].includes(key),
  );
  return (
    <div className="audit-details-content">
      <h3>{changes.length ? 'What changed' : 'Activity details'}</h3>
      {changes.length > 0 && (
        <table className="audit-changes-table" aria-label="Changes for this activity">
          <thead>
            <tr>
              <th scope="col">Field</th>
              <th scope="col">Before</th>
              <th scope="col">After</th>
            </tr>
          </thead>
          <tbody>
            {changes.map((change) => (
              <tr key={change.key}>
                <th scope="row">{change.label}</th>
                <td data-label="Before">{change.before}</td>
                <td data-label="After">{change.after}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {metadata.length > 0 && (
        <dl className="audit-metadata">
          {metadata.map(([key, value]) => (
            <div key={key}>
              <dt>{auditFieldLabel(key)}</dt>
              <dd>{auditValue(value)}</dd>
            </div>
          ))}
        </dl>
      )}
      {!changes.length && !metadata.length && (
        <p>No additional details were recorded for this activity.</p>
      )}
      <details className="audit-raw-details">
        <summary>Technical details</summary>
        <pre>{JSON.stringify(entry.details, null, 2)}</pre>
      </details>
    </div>
  );
}
