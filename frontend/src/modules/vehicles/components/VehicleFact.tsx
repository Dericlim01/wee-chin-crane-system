import type { ReactNode } from 'react';
import { VehicleIcon, type VehicleIconName } from './VehicleIcon';

export function VehicleFact({
  label,
  icon,
  emphasis = false,
  children,
}: {
  label: string;
  icon: VehicleIconName;
  emphasis?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={emphasis ? 'vehicle-fact-emphasis' : undefined}>
      <dt>
        <span className="vehicle-fact-icon">
          <VehicleIcon name={icon} />
        </span>
        <span>{label}</span>
      </dt>
      <dd>{children}</dd>
    </div>
  );
}
