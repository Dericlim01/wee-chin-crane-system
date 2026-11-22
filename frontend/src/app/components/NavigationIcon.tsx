import type { ReactNode } from 'react';

const icons: Record<string, ReactNode> = {
  Overview: <path d="m3 11 9-8 9 8v10h-6v-7H9v7H3V11Z" />,
  Vehicles: (
    <>
      <path d="M3 6h12v12H3V6Zm12 5h4l3 4v3h-7M6 18h11" />
      <circle cx="6" cy="19" r="2" />
      <circle cx="18" cy="19" r="2" />
    </>
  ),
  Documents: <path d="M14 3H5v18h14V8l-5-5Zm0 0v5h5M8 12h8m-8 4h8" />,
  Jobs: (
    <>
      <rect x="4" y="5" width="16" height="16" rx="2" />
      <path d="M9 3h6v5H9V3Zm-1 9h8m-8 4h6" />
    </>
  ),
  Staff: (
    <>
      <circle cx="9" cy="7" r="3" />
      <path d="M3 21v-3a6 6 0 0 1 12 0v3M17 4a3 3 0 0 1 0 6m1 4a5 5 0 0 1 3 4v3" />
    </>
  ),
  'Work register': (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M7 3v5m10-5v5M3 11h18m-13 4h3m2 3h3" />
    </>
  ),
  Reports: <path d="M5 3h11l4 4v14H4V3h1Zm11 0v5h4M8 11v6m4-8v8m4-4v4M7 18h10" />,
  Maintenance: <path d="m15 4-4 4 5 5 4-4a7 7 0 0 1-9 9l-6 5-4-4 6-6a7 7 0 0 1 8-9Z" />,
  Repairs: (
    <path d="m3 3 6 6-2 3L1 6l2-3Zm18 0-6 6 2 3 6-6-2-3ZM9 12l-6 8 2 2 7-7m3-3 6 8-2 2-7-7" />
  ),
  Breakdowns: (
    <>
      <path d="m15 3-3 4 4 4 4-3a6 6 0 0 1-8 7l-7 7-3-3 7-7a6 6 0 0 1 6-9Z" />
      <path d="M20 15v3m0 3h.01" />
    </>
  ),
  Permissions: <path d="m12 3 9 4v5c0 5-4 8-9 10-5-2-9-5-9-10V7l9-4Z" />,
  Security: <path d="m12 2 9 4v6c0 5-5 9-9 11-4-2-9-6-9-11V6l9-4Z" />,
  'Audit log': <path d="M9 5h12M9 12h12M9 19h12M3 5h1m-1 7h1m-1 7h1" />,
  Notifications: <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m7 13h4" />,
  Account: (
    <>
      <circle cx="12" cy="7" r="4" />
      <path d="M3 22v-3a9 9 0 0 1 18 0v3" />
    </>
  ),
};

export function NavigationIcon({ page }: { page: string }) {
  return (
    <svg
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {icons[page === 'My report' ? 'Reports' : page] ?? icons.Documents}
    </svg>
  );
}
