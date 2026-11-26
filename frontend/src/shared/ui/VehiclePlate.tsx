/**
 * A crane's registration shown like a number plate, so it is the first thing seen.
 * Brand and model, when given, follow in small text; a vehicle without a registration shows its
 * asset code instead.
 */
export function VehiclePlate({
  registration,
  assetCode,
  detail,
}: {
  registration?: string | null;
  assetCode?: string | null;
  /** Secondary text such as brand and model. */
  detail?: string | null;
}) {
  const plate = registration?.trim();
  const extra = detail?.trim();
  return (
    <span className="vehicle-plate-group">
      {plate ? (
        <span className="vehicle-plate">{plate.toUpperCase()}</span>
      ) : (
        <span className="vehicle-plate is-missing">
          {assetCode?.trim() ? `${assetCode.trim()} · no registration` : 'No registration'}
        </span>
      )}
      {extra && <small className="vehicle-plate-detail">{extra}</small>}
    </span>
  );
}

/** "Kato KR-25H" style secondary text from a vehicle snapshot. */
export const vehicleDetail = (identity: { brand?: string | null; model?: string | null }) =>
  [identity.brand, identity.model].filter((part) => part && part.trim()).join(' ');
