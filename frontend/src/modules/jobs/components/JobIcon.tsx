import type { ReactNode } from 'react';

const icons = {
  back: <path d="M20 12H4m6-6-6 6 6 6" />,
  hook: (
    <>
      <path d="M9.5 2.5h5V6a2.5 2.5 0 0 1-5 0V2.5Z" />
      <path d="M12 8.5v3" />
      <path d="M12 11.5c2.1 0 3.5 1.5 3.5 3.8 0 2.4-1.7 4.2-3.9 4.2-2 0-3.6-1.5-3.6-3.5" />
      <path d="m8 16-1.5-1.6" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.8-3.8" />
    </>
  ),
  layers: (
    <>
      <path d="m12 3 9 5-9 5-9-5 9-5Z" />
      <path d="m3 13 9 5 9-5M3 17.5l9 5 9-5" />
    </>
  ),
  crane: (
    <>
      <path d="M3 21h8M7 21V9M7 9l9-6M7 9h11M18 9v7" />
      <circle cx="18" cy="18" r="1.8" />
    </>
  ),
  play: <path d="M8 5.5v13l11-6.5-11-6.5Z" />,
  calendarCheck: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M7 2v6m10-6v6M3 11h18m-11 5 2 2 4-4" />
    </>
  ),
  chevron: <path d="m6 9 6 6 6-6" />,
  site: (
    <>
      <path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0Z" />
      <circle cx="12" cy="10" r="3" />
    </>
  ),
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M7 2v6m10-6v6M3 11h18m-13 4h2m4 3h2" />
    </>
  ),
  customer: (
    <>
      <circle cx="12" cy="7" r="3" />
      <path d="M5 21v-3a7 7 0 0 1 14 0v3H5Zm-1-9a4 4 0 0 1 0-8m16 8a4 4 0 0 0 0-8M1 21v-4a4 4 0 0 1 3-4m19 8v-4a4 4 0 0 0-3-4" />
    </>
  ),
  worker: (
    <>
      <circle cx="12" cy="6" r="4" />
      <path d="M4 23v-4a8 8 0 0 1 16 0v4" />
    </>
  ),
  vehicle: (
    <>
      <path d="M2 17h20v4H2V17Zm2 0v-6h5l3 6M9 11 21 3l-5 14M21 3v9m-1 0v2a1 1 0 0 0 2 0M6 21v2m12-2v2" />
    </>
  ),
  notes: (
    <>
      <path d="M4 3h16a1 1 0 0 1 1 1v12l-5 5H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Zm12 18v-5h5M7 8h10M7 12h7" />
    </>
  ),
  warning: (
    <>
      <path d="m10.3 3.8-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3.2l-8-14a2 2 0 0 0-3.4 0Z" />
      <path d="M12 8v6m0 3h.01" />
    </>
  ),
  edit: <path d="m16 3 5 5-12 12-6 1 1-6L16 3Zm-2 2 5 5M12 21h9" />,
  cancel: <path d="m5 5 14 14M19 5 5 19" />,
  check: <path d="m4 12 5 5L20 6" />,
  refresh: (
    <>
      <path d="M20 7v5h-5M4 17v-5h5" />
      <path d="M6 7a7 7 0 0 1 12-1l2 6M4 12l2 6a7 7 0 0 0 12-1" />
    </>
  ),
  history: (
    <>
      <path d="M3 4v5h5M3 9a9 9 0 1 1 1 9M12 7v5l3 2" />
    </>
  ),
  next: <path d="m9 5 7 7-7 7" />,
} satisfies Record<string, ReactNode>;

export function JobIcon({ name }: { name: keyof typeof icons }) {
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
      focusable="false"
    >
      {icons[name]}
    </svg>
  );
}
