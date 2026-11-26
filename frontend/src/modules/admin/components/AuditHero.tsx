import { FleetLandscape } from '../../../shared/illustrations/FleetLandscape';
import type { AuditSummaryData } from '../audit.types';
import { AuditIcon } from './AuditIcon';

const cards = [
  { key: 'total', label: 'Total activities', icon: 'clock' },
  { key: 'accounts', label: 'Accounts', icon: 'users' },
  { key: 'permissions', label: 'Permissions', icon: 'shield' },
  { key: 'security', label: 'Security', icon: 'lock' },
] as const;
export function AuditHero({
  summary,
  loading,
  error,
}: {
  summary?: AuditSummaryData;
  loading: boolean;
  error: boolean;
}) {
  return (
    <>
      <header className="audit-hero">
        <span className="audit-hero-icon">
          <AuditIcon name="document" />
        </span>
        <div>
          <span className="eyebrow">WEE CHIN / COMPANY OPERATIONS</span>
          <h1>Audit log</h1>
          <p>A record of account, permission, and security changes.</p>
        </div>
        <FleetLandscape className="audit-hero-art" />
      </header>
      <section className="audit-summary" aria-label="Audit summary" aria-busy={loading}>
        {cards.map((card) => (
          <article key={card.key} className={`audit-stat audit-stat-${card.key}`}>
            <span className="audit-stat-icon">
              <AuditIcon name={card.icon} />
            </span>
            <div>
              <p>{card.label}</p>
              <strong
                aria-label={`${card.label}: ${loading || error || !summary ? 'unavailable' : summary[card.key]}`}
              >
                {loading || error || !summary ? '—' : summary[card.key]}
              </strong>
            </div>
          </article>
        ))}
      </section>
    </>
  );
}
