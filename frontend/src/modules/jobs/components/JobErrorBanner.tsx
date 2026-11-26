import type { RefObject } from 'react';
import { JobIcon } from './JobIcon';

/**
 * Why a job could not be saved: a headline, every reason as its own line, and what to do next.
 * Used by the job form and the inline editor on the job page.
 */
export function JobErrorBanner({
  error,
  problems,
  errors,
  conflict,
  alert,
  className = '',
  onReload,
}: {
  error: string;
  problems: string[];
  errors: Record<string, string>;
  conflict: boolean;
  alert: RefObject<HTMLDivElement | null>;
  className?: string;
  onReload?: () => void;
}) {
  const resources = 'workerIds' in errors || 'vehicleIds' in errors;
  return (
    <div
      ref={alert}
      tabIndex={-1}
      className={`notice error job-error-banner ${className}`}
      role="alert"
    >
      <span className="job-error-icon">
        <JobIcon name="warning" />
      </span>
      <div>
        <strong>{error}</strong>
        {problems.length > 0 && (
          <ul>
            {problems.map((message, index) => (
              <li key={index}>{message}</li>
            ))}
          </ul>
        )}
        <p>
          {resources
            ? 'Choose a different worker or vehicle, or change the dates. Unavailable ones are greyed out in the lists. '
            : ''}
          Your entries are kept.
        </p>
        {conflict && onReload && (
          <button type="button" onClick={onReload}>
            Reload job (discards unsaved values)
          </button>
        )}
      </div>
    </div>
  );
}
