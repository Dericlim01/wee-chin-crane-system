import type { ReactNode } from 'react';

const icons = {
  back: <path d="M20 12H4m6-6-6 6 6 6" />,
  vehicle: (
    <>
      <path d="m5 6-3 8v5h3m14 0h3v-5l-3-8H5Zm-3 8h20M6 10h12M6 19h12" />
      <circle cx="6" cy="16" r="1" />
      <circle cx="18" cy="16" r="1" />
    </>
  ),
  crane: (
    <>
      <rect x="2" y="18" width="15" height="4" rx="2" />
      <path d="M4 18v-6h5l3 6M9 12 21 2l-5 14-4-4M12 10l6 2M15 7l4 1M21 2v11m-1 0v2a1 1 0 0 0 2 0M4 15h5" />
      <path d="M5 20h.01M9 20h.01M13 20h.01" />
    </>
  ),
  document: (
    <>
      <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9l-6-6Zm0 0v6h6M8 13h8M8 17h8M8 9h2" />
    </>
  ),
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
  plus: <path d="M12 5v14M5 12h14" />,
  open: <path d="M14 3h7v7m0-7L10 14M10 3H4a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-6" />,
  addDocument: (
    <>
      <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h6M14 3v6h6l-6-6Z" />
      <circle cx="18" cy="18" r="5" />
      <path d="M18 15v6M15 18h6" />
    </>
  ),
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M7 2v6m10-6v6M3 11h18" />
    </>
  ),
  edit: (
    <>
      <path d="m16 3 5 5-12 12-6 1 1-6L16 3Zm-2 2 5 5M20 14v7H3V4h8" />
    </>
  ),
  save: (
    <>
      <path d="M4 3h13l4 4v14H3V3h1ZM7 3v6h10V3M7 21v-8h10v8M14 4v3" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v6M12 7h.01" />
    </>
  ),
  warning: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v6M12 17h.01" />
    </>
  ),
  alert: (
    <>
      <path d="m10.3 4.2-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-2.8l-8-14a2 2 0 0 0-3.4 0Z" />
      <path d="M12 9v5M12 17h.01" />
    </>
  ),
  check: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m8 12 3 3 5-6" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export function DocumentIcon({ name }: { name: keyof typeof icons }) {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {icons[name]}
    </svg>
  );
}
