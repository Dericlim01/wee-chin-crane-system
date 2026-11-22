import { statusLabels } from '../documents.utils';
import { DocumentIcon } from './DocumentIcon';
export function Indicator({
  status,
  showIcon = false,
  warningIcon = 'warning',
}: {
  status: string;
  showIcon?: boolean;
  warningIcon?: 'warning' | 'alert';
}) {
  return (
    <span className={`pill document-${status}`}>
      {showIcon && (
        <DocumentIcon
          name={
            status === 'valid'
              ? 'check'
              : ['missing', 'expired', 'not_configured'].includes(status)
                ? warningIcon
                : 'clock'
          }
        />
      )}
      {statusLabels[status] ?? status}
    </span>
  );
}
