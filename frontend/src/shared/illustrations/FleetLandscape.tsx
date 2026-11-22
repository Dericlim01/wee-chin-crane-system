export function FleetLandscape({ className }: { className: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 720 170"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M0 168c95-5 115-53 204-50s100 46 179 21 87-15 126-20 95-52 159-24l52 17v58H0Z"
        fill="#e6f0e9"
      />
      <path d="M230 170c120-25 111-41 198-20s91-42 159-56 81-9 133 7v69H230Z" fill="#d4e8d9" />
      <g stroke="#b0d6bc" strokeWidth="2" strokeLinejoin="round">
        <path d="M388 148V57l87-24 8 5-87 28V148M350 73l125-40M350 73h46M388 57l8 9m-8 4 8 9-8 9 8 9-8 9 8 9-8 9 8 9-8 9M368 67l5-6 8 4M400 54l10 5 6-10 10 5 5-10 10 5 6-10 10 5M475 33v44" />
      </g>
      <g stroke="#1a714b" strokeWidth="2" strokeLinejoin="round">
        <path d="m562 41 84 81 12-15-91-73Z" fill="#4b9b6c" />
        <path d="m563 40 85 78" stroke="#b4d8bb" strokeWidth="3" />
        <path d="M563 40v42m-2 0v7c0 5 6 5 6 0" />
        <circle cx="564" cy="37" r="5" fill="#459766" />
        <path d="M539 129h-18l-7 17v14h135v-24h-22v-13h-20v13h-67Z" fill="#398b58" />
        <path d="M521 134h13v15h-19l6-15Z" fill="#d1e5d4" />
        <path d="M540 144h98v11h-98Z" fill="#63a879" />
        <path d="M600 118h25v17h-25Z" fill="#6dae83" />
        <path d="M604 121h16v10h-16Z" fill="#d2e8d8" />
        <path d="M512 155h141" strokeWidth="4" />
        {[526, 574, 609, 636].map((x) => (
          <g key={x}>
            <circle cx={x} cy="157" r="9" fill="#245f3e" />
            <circle cx={x} cy="157" r="4" fill="#c8deca" />
          </g>
        ))}
      </g>
    </svg>
  );
}
