import { historyChanges, historyHasNoChanges } from '../job-history';

export function JobHistoryDetails({ details }: { details: unknown }) {
  const changes = historyChanges(details);
  const reason =
    details && typeof details === 'object' && 'reason' in details ? details.reason : undefined;
  return (
    <div className="job-history-content">
      {typeof reason === 'string' && reason.trim() && (
        <p>
          <strong>Reason:</strong> {reason}
        </p>
      )}
      {changes.length ? (
        <table className="job-history-changes" aria-label="Changes to this job">
          <thead>
            <tr>
              <th scope="col">Field</th>
              <th scope="col">Before</th>
              <th scope="col">After</th>
            </tr>
          </thead>
          <tbody>
            {changes.map((change) => (
              <tr key={change.field}>
                <th scope="row">{change.label}</th>
                <td data-label="Before">{change.before}</td>
                <td data-label="After">{change.after}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="job-history-empty">
          {historyHasNoChanges(details)
            ? 'The job was saved with no changes to its details.'
            : 'Field-level details are unavailable for this history entry.'}
        </p>
      )}
    </div>
  );
}
