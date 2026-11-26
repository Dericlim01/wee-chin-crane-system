import type { ReactNode } from 'react';

const icons = {
  registration: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M6 9v6m4-6v6m4-6v6m4-6v6M6 12h4m4 0h4" />
    </>
  ),
  brand: (
    <>
      <path d="M3 4h8l10 10-7 7L4 11 3 4Z" />
      <circle cx="7.5" cy="8" r="1" />
    </>
  ),
  vehicle: (
    <>
      <path d="M3 7h11v10H3zM14 11h4l3 4v2h-7M3 17H2" />
      <circle cx="6" cy="18" r="2" />
      <circle cx="18" cy="18" r="2" />
      <path d="M5 4h6" />
    </>
  ),
  check: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m8 12 3 3 5-6" />
    </>
  ),
  operation: (
    <>
      <path d="m4 4 5 5m6 6 5 5M15 4a5 5 0 0 0-6 6L3 16a3 3 0 0 0 5 5l6-6a5 5 0 0 0 6-6l-4 3-4-4 3-4Z" />
    </>
  ),
  settings: (
    <>
      <path d="m9 3-1 3-3 1-2 5 2 5 3 1 1 3h6l1-3 3-1 2-5-2-5-3-1-1-3H9Z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  plus: <path d="M12 4v16M4 12h16" />,
  refresh: (
    <>
      <path d="M20 7v5h-5M4 17v-5h5" />
      <path d="M6 7a7 7 0 0 1 12-1l2 6M4 12l2 6a7 7 0 0 0 12-1" />
    </>
  ),
  eye: (
    <>
      <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  edit: (
    <>
      <path d="m16 3 5 5-12 12-6 1 1-6L16 3Z" />
      <path d="m14 5 5 5" />
    </>
  ),
  archive: (
    <>
      <rect x="3" y="3" width="18" height="5" rx="1" />
      <path d="M5 8v13h14V8M10 12h4" />
    </>
  ),
  capacity: <path d="M9 7V5a3 3 0 0 1 6 0v2M7 7h10l3 14H4L7 7Z" />,
  calendar: (
    <>
      <rect x="4" y="5" width="16" height="16" rx="2" />
      <path d="M8 3v4m8-4v4M4 11h16" />
    </>
  ),
  updated: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  notes: (
    <>
      <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9l-6-6Zm0 0v6h6M8 13h8M8 17h5" />
    </>
  ),
  subtype: (
    <>
      <path d="M9 5h11M9 12h11M9 19h11M4 5h.01M4 12h.01M4 19h.01" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v6M12 7h.01" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type VehicleIconName = keyof typeof icons;
export function VehicleIcon({ name }: { name: VehicleIconName }) {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {icons[name]}
    </svg>
  );
}
