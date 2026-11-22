import type { ReactNode } from 'react';

const icons: Record<string, ReactNode> = {
  shield: <path d="m12 3 9 4v5c0 5-4 8-9 10-5-2-9-5-9-10V7l9-4Z" />,
  people: (
    <>
      <circle cx="9" cy="7" r="3" />
      <path d="M2 21v-3a7 7 0 0 1 14 0v3M17 4a3 3 0 0 1 0 6m1 4a5 5 0 0 1 4 5v2" />
    </>
  ),
  crown: <path d="m3 6 5 4 4-7 4 7 5-4-3 14H6L3 6Zm3 10h12" />,
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v6m0-10h.01" />
    </>
  ),
  reset: <path d="M20 8a8 8 0 1 0 1 8M20 3v6h-6" />,
  check: <path d="m4 12 5 5L20 6" />,
  lock: (
    <>
      <rect x="5" y="10" width="14" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2" />
    </>
  ),
  app: (
    <>
      <rect x="3" y="3" width="18" height="14" rx="2" />
      <path d="M8 22h8m-4-5v5M3 13h18" />
    </>
  ),
  jobs: (
    <>
      <rect x="3" y="5" width="18" height="17" rx="2" />
      <path d="M7 2v6m10-6v6M3 11h18m-13 4h3m2 3h3" />
    </>
  ),
  work: (
    <>
      <rect x="5" y="5" width="14" height="17" rx="2" />
      <path d="M9 3h6v5H9V3Zm-1 10h8m-8 4h6" />
    </>
  ),
  vehicles: (
    <>
      <path d="M3 6h12v12H3V6Zm12 5h4l3 4v3h-7" />
      <circle cx="6" cy="19" r="2" />
      <circle cx="18" cy="19" r="2" />
    </>
  ),
  documents: <path d="M14 2H5v20h14V7l-5-5Zm0 0v5h5M8 12h8m-8 5h8" />,
  notifications: <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 13h4" />,
  maintenance: <path d="m15 3-4 4 5 5 4-4a7 7 0 0 1-9 9l-6 5-3-3 6-6a7 7 0 0 1 7-10Z" />,
  breakdowns: (
    <>
      <path d="m12 3 10 18H2L12 3Z" />
      <path d="M12 9v5m0 3h.01" />
    </>
  ),
  reports: (
    <>
      <path d="M5 2h10l5 5v15H5V2Zm10 0v5h5M9 17v-3m4 3V9m4 8v-5" />
    </>
  ),
};
export function PermissionIcon({ name }: { name: string }) {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {icons[
        name === 'workers'
          ? 'people'
          : name === 'administration'
            ? 'shield'
            : name === 'repairs'
              ? 'maintenance'
              : name
      ] ?? icons.shield}
    </svg>
  );
}
