import { useId, useRef, useState, type FormEvent } from 'react';
import { api, ApiError } from '../../../shared/api/client';
import type { Props } from '../breakdowns.types';
import { BreakdownVehicleField } from './BreakdownVehicleField';
import { DateField } from '../../../shared/forms/DateField';
export function BreakdownForm({
  vehicleId,
  authenticated,
  onSubmitted,
  onCancel,
  onAccessError,
}: {
  vehicleId?: string;
  authenticated: boolean;
  onSubmitted: (r: { id: string; reference: string }) => void;
  onCancel: () => void;
  onAccessError: Props['onAccessError'];
}) {
  const [key] = useState(() => crypto.randomUUID());
  const [draft, setDraft] = useState(() => ({
    vehicleId: vehicleId || '',
    problemSummary: '',
    site: '',
    details: '',
    selfReportedContact: '',
    latitude: '',
    longitude: '',
    occurredAt: new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 16),
  }));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [geo, setGeo] = useState('');
  const [locationError, setLocationError] = useState('');
  const locationId = useId();
  const locationFields = useRef<HTMLFieldSetElement>(null);
  const hasLatitude = draft.latitude !== '';
  const hasLongitude = draft.longitude !== '';
  const hasCoordinates = hasLatitude && hasLongitude;
  const locationDescription = `${locationId}-help${locationError ? ` ${locationId}-error` : ''}`;
  function fail(e: unknown) {
    setError(
      e instanceof Error
        ? e.message +
            (e instanceof ApiError && e.fields.length
              ? ' ' + e.fields.map((f) => `${f.field}: ${f.message}`).join('; ')
              : '')
        : 'Unable to submit.',
    );
    if (e instanceof ApiError && [401, 403].includes(e.status)) onAccessError(e);
  }
  const change = (k: string, v: string) => {
    setDraft((d) => ({ ...d, [k]: v }));
    if (['site', 'latitude', 'longitude'].includes(k)) setLocationError('');
  };
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (hasLatitude !== hasLongitude) {
      setLocationError(
        'Provide both latitude and longitude, or clear both to use only the typed location.',
      );
      locationFields.current
        ?.querySelector<HTMLInputElement>(hasLatitude ? '[name="longitude"]' : '[name="latitude"]')
        ?.focus();
      return;
    }
    if (!draft.site.trim() && !hasCoordinates) {
      setLocationError(
        'Enter a site/location or provide GPS coordinates. You can also provide both.',
      );
      locationFields.current?.querySelector<HTMLInputElement>('[name="site"]')?.focus();
      return;
    }
    setLocationError('');
    setBusy(true);
    setError('');
    try {
      onSubmitted(
        await api('/breakdowns', 'POST', {
          ...draft,
          occurredAt: draft.occurredAt
            ? new Date(draft.occurredAt + '+08:00').toISOString()
            : undefined,
          submissionKey: key,
          latitude: draft.latitude === '' ? null : Number(draft.latitude),
          longitude: draft.longitude === '' ? null : Number(draft.longitude),
          selfReportedContact: authenticated ? null : draft.selfReportedContact || null,
        }),
      );
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }
  function locate() {
    setGeo('Requesting your location…');
    if (!navigator.geolocation) {
      setGeo('Location unavailable. Enter site text and submit without coordinates.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLocationError('');
        setDraft((d) => ({
          ...d,
          latitude: String(p.coords.latitude),
          longitude: String(p.coords.longitude),
        }));
        setGeo('GPS location added. You can also enter a site or address.');
      },
      (e) =>
        setGeo(
          e.code === e.PERMISSION_DENIED
            ? 'Location permission denied. Enter site text and submit without coordinates.'
            : 'Location unavailable. Enter site text and submit without coordinates.',
        ),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    );
  }
  return (
    <section className="panel breakdown-report-form">
      <h2>Report a vehicle breakdown</h2>
      <p>
        Choose a vehicle, describe the problem and provide a typed location, GPS location, or both.
        The date and time start at now; adjust them if the breakdown happened earlier. Office staff
        will review this report.
      </p>
      {error && (
        <p className="notice error" role="alert">
          {error} Your entered values and submission key are preserved. Retry with the same values;
          changing a previously accepted submission returns a conflict.
        </p>
      )}
      <form onSubmit={(e) => void submit(e)}>
        <BreakdownVehicleField
          value={draft.vehicleId}
          onChange={(id) => change('vehicleId', id)}
          onAccessError={onAccessError}
          disabled={busy}
        />
        <label>
          <span className="breakdown-field-label">
            <span className="breakdown-required-mark" aria-hidden="true">
              *
            </span>
            Problem summary
          </span>
          <textarea
            rows={1}
            className="breakdown-resizable-input"
            required
            maxLength={2000}
            value={draft.problemSummary}
            onChange={(e) => change('problemSummary', e.target.value)}
          />
        </label>
        <fieldset
          className="breakdown-location-section"
          ref={locationFields}
          aria-describedby={locationDescription}
        >
          <legend>
            <span className="breakdown-field-label">
              <span className="breakdown-required-mark" aria-hidden="true">
                *
              </span>
              Location
              <span id={`${locationId}-help`} className="help">
                Enter a site/location, use your GPS location, or provide both. At least one is
                needed.
              </span>
            </span>
          </legend>
          <label>
            Site / location
            <input
              name="site"
              maxLength={300}
              placeholder="Job site, office or yard"
              value={draft.site}
              onChange={(e) => change('site', e.target.value)}
              aria-describedby={locationDescription}
              aria-invalid={!!locationError && !draft.site.trim() && !hasCoordinates}
            />
          </label>
          <div className="breakdown-coordinates">
            <label>
              Latitude
              <input
                type="number"
                name="latitude"
                min="-90"
                max="90"
                step="any"
                value={draft.latitude}
                onChange={(e) => change('latitude', e.target.value)}
                aria-describedby={locationDescription}
                aria-invalid={!!locationError && !hasLatitude && hasLongitude}
              />
            </label>
            <label>
              Longitude
              <input
                type="number"
                name="longitude"
                min="-180"
                max="180"
                step="any"
                value={draft.longitude}
                onChange={(e) => change('longitude', e.target.value)}
                aria-describedby={locationDescription}
                aria-invalid={!!locationError && hasLatitude && !hasLongitude}
              />
            </label>
            <button type="button" onClick={locate}>
              Use my location
            </button>
          </div>
          <p className="help">
            GPS access is requested only when you click Use my location. You can also enter
            coordinates manually.
          </p>
          {locationError && (
            <p id={`${locationId}-error`} className="breakdown-location-error" role="alert">
              {locationError}
            </p>
          )}
          {geo && <p role="status">{geo}</p>}
        </fieldset>
        <DateField
          time
          label="Occurred at · Malaysia time (optional, defaults to now)"
          value={draft.occurredAt}
          onChange={(v) => change('occurredAt', v)}
        />
        <label>
          Additional details (optional)
          <textarea
            rows={1}
            className="breakdown-resizable-input"
            maxLength={4000}
            value={draft.details}
            onChange={(e) => change('details', e.target.value)}
          />
        </label>
        {!authenticated && (
          <label>
            Name / contact (optional · self-reported, unverified)
            <input
              maxLength={200}
              value={draft.selfReportedContact}
              onChange={(e) => change('selfReportedContact', e.target.value)}
            />
          </label>
        )}
        <div className="actions">
          <button className="primary" disabled={busy}>
            {busy ? 'Submitting…' : 'Submit breakdown'}
          </button>
          <button type="button" disabled={busy} onClick={onCancel}>
            Back without submitting
          </button>
        </div>
      </form>
    </section>
  );
}
