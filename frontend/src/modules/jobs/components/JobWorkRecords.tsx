import { useState } from 'react';
import { Work } from '../../work/index';
import type { Job } from '../jobs.types';
import { JobIcon } from './JobIcon';

export function JobWorkRecords({
  job,
  permissions,
  onAccessError,
}: {
  job: Job;
  permissions: string[];
  onAccessError: (error: Error) => void;
}) {
  const [loaded, setLoaded] = useState(false);
  if (!permissions.includes('work.all') && !permissions.includes('work.own.read')) return null;
  return (
    <details
      className="job-work-records"
      onToggle={(event) => {
        if (event.currentTarget.open) setLoaded(true);
      }}
    >
      <summary>
        <JobIcon name="next" />
        Work records <span className="job-optional-label">Optional</span>
      </summary>
      <p className="help">
        Use this only when you need to record hours worked. Manage hire dates, cranes and workers in
        the job above.
      </p>
      {loaded && (
        <Work
          job={job}
          own={!permissions.includes('work.all')}
          permissions={permissions}
          onAccessError={onAccessError}
        />
      )}
    </details>
  );
}
