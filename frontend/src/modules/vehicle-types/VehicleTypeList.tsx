import type { VehicleType } from './vehicle-types.types';
export function VehicleTypeList({
  items,
  loading,
  loadError,
  success,
  onReload,
  onBack,
  onAdd,
  onEdit,
}: {
  items: VehicleType[];
  loading: boolean;
  loadError: string;
  success: string;
  onReload: () => void;
  onBack: () => void;
  onAdd: () => void;
  onEdit: (type: VehicleType) => void;
}) {
  return (
    <section className="panel vehicle-types-panel">
      <button type="button" className="back-button" onClick={onBack}>
        ← Back to vehicles
      </button>
      <div className="vehicle-types-heading">
        <h2>Vehicle types</h2>
        <div className="actions">
          <button
            type="button"
            className="primary"
            disabled={loading || !!loadError}
            onClick={onAdd}
          >
            Add vehicle type
          </button>
          <button type="button" disabled={loading} onClick={onReload}>
            Refresh types
          </button>
        </div>
      </div>
      <p className="muted">
        Browse vehicle types and their measurement and subtype settings. Add a type or choose Edit
        to manage it.
      </p>
      {success && (
        <p className="notice success" role="status">
          {success}
        </p>
      )}
      {loadError && (
        <div className="notice error" role="alert">
          {loadError}{' '}
          <button type="button" onClick={onReload}>
            Retry types
          </button>
        </div>
      )}
      {loading ? (
        <p role="status">Loading vehicle types…</p>
      ) : (
        <div className="vehicle-type-list">
          {items.map((type) => (
            <article key={type.code}>
              <div>
                <strong>{type.name}</strong>
                <p>
                  {type.hasLiftingCapacity
                    ? type.capacityUnit === 'metres'
                      ? 'Working height (metres)'
                      : 'Lifting capacity (tonnes)'
                    : 'No measurement field'}{' '}
                  ·{' '}
                  <span className={type.active ? '' : 'inactive'}>
                    {type.active ? 'Active' : 'Inactive'}
                  </span>
                </p>
                {!!type.variantOptions?.length && (
                  <p>
                    {type.variantLabel || 'Subtype'}: {type.variantOptions.join(' · ')}
                  </p>
                )}
              </div>
              <button
                type="button"
                disabled={loading}
                onClick={() => onEdit(type)}
                aria-label={`Edit ${type.name}`}
              >
                Edit
              </button>
            </article>
          ))}
        </div>
      )}
      {!loading && !loadError && !items.length && (
        <p>No vehicle types yet. Add your first type to get started.</p>
      )}
    </section>
  );
}
