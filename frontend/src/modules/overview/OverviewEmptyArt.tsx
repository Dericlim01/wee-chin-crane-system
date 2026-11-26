export function OverviewEmptyArt() {
  return (
    <svg
      className="overview-empty-art"
      viewBox="0 0 340 180"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M30 144c0-21 15-35 36-37 2-22 19-37 42-34 3-41 62-50 80-12 28-20 70-2 73 30 37-3 64 24 52 48 9 17-5 27-26 27H63c-21 0-33-7-33-22Z"
        fill="#edf5eb"
      />
      <rect
        x="105"
        y="31"
        width="98"
        height="116"
        rx="6"
        fill="white"
        stroke="#2b7650"
        strokeWidth="5"
      />
      <path d="M134 31v-5h9a10 10 0 0 1 20 0h10v10h-39v-5Z" fill="#2b7650" />
      <path d="M150 26a3 3 0 0 1 6 0" stroke="white" strokeWidth="3" />
      {[62, 86, 110].map((y) => (
        <g key={y}>
          <path
            d={`m120 ${y} 5 5 9-10`}
            stroke="#63ac40"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path d={`M143 ${y}h42m-42 8h24`} stroke="#d8e9d8" strokeWidth="4" />
        </g>
      ))}
      <path d="M177 128h91v22h-91v-22Z" fill="#377e4e" />
      <path d="M252 122h21l12 17v11h-33v-28Z" fill="#4d9b62" />
      <path d="M258 126h12l8 12h-20v-12Z" fill="#cee6d4" />
      <path d="m207 130 86-66-5-6-91 60Z" fill="#347a4b" />
      <path d="m215 119 71-57" stroke="#84b88c" strokeWidth="3" />
      <path d="M290 64v37m-1 0v5a3 3 0 1 0 4 0" stroke="#2a6542" strokeWidth="3" />
      <circle cx="290" cy="62" r="5" fill="#1d5c38" />
      {[193, 213, 270].map((x) => (
        <g key={x}>
          <circle cx={x} cy="150" r="10" fill="#144a31" />
          <circle cx={x} cy="150" r="4" fill="#97c5a1" />
        </g>
      ))}
    </svg>
  );
}
