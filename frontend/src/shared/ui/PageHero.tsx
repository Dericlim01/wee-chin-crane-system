import type { ReactNode } from 'react';
import { FleetLandscape } from '../illustrations/FleetLandscape';

/** The illustrated header every register page starts with. */
export function PageHero({
  icon,
  title,
  description,
  eyebrow = 'WEE CHIN / COMPANY OPERATIONS',
}: {
  icon: ReactNode;
  title: string;
  description: string;
  eyebrow?: string;
}) {
  return (
    <section className="page-hero">
      <span className="page-hero-icon">{icon}</span>
      <div>
        <span className="eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      <FleetLandscape className="page-hero-art" />
    </section>
  );
}
