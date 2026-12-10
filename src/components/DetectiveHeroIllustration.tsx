export function DetectiveHeroIllustration() {
  return (
    <svg
      className="hero-illustration"
      viewBox="0 0 340 200"
      fill="none"
      role="img"
      aria-hidden="true"
    >
      {/* Case file dossier backdrop */}
      <rect x="14" y="22" width="312" height="158" rx="14" fill="#13203d" stroke="#334155" />
      <path d="M28 22h76l12 16H28V22z" fill="#d97706" opacity="0.9" />
      <line x1="30" y1="54" x2="310" y2="54" stroke="#24355a" strokeDasharray="4 4" />

      {/* Evidence Slot 1: Backpack */}
      <g transform="translate(42, 74)">
        <rect x="0" y="0" width="66" height="78" rx="10" fill="#1b2b4d" stroke="#475569" />
        <path d="M23 26v-4a10 10 0 0 1 20 0v4" stroke="#f59e0b" strokeWidth="2.2" />
        <rect x="15" y="26" width="36" height="32" rx="6" stroke="#cbd5e1" strokeWidth="2" />
        <path d="M23 40h20" stroke="#f59e0b" strokeWidth="2" strokeLinecap="round" />
      </g>

      {/* Evidence Slot 2: Electronics */}
      <g transform="translate(137, 74)">
        <rect x="0" y="0" width="66" height="78" rx="10" fill="#1b2b4d" stroke="#475569" />
        <rect x="21" y="16" width="24" height="44" rx="5" stroke="#cbd5e1" strokeWidth="2" />
        <circle cx="33" cy="51" r="2" fill="#f59e0b" />
        <path d="M27 24h12" stroke="#f59e0b" strokeWidth="2" strokeLinecap="round" />
      </g>

      {/* Evidence Slot 3: Bottle */}
      <g transform="translate(232, 74)">
        <rect x="0" y="0" width="66" height="78" rx="10" fill="#1b2b4d" stroke="#475569" />
        <path
          d="M27 16h12v6l4 5v29a3 3 0 0 1-3 3H26a3 3 0 0 1-3-3V27l4-5v-6z"
          stroke="#cbd5e1"
          strokeWidth="2"
        />
        <path d="M24 37h18" stroke="#f59e0b" strokeWidth="2" />
      </g>

      {/* Animated scanning magnifying glass */}
      <g className="hero-scanner-glass">
        <circle
          cx="75"
          cy="112"
          r="32"
          fill="#fbbf24"
          fillOpacity="0.12"
          stroke="#fbbf24"
          strokeWidth="4"
        />
        <circle cx="65" cy="100" r="8" stroke="#fef3c7" strokeWidth="2" strokeOpacity="0.55" />
        <line
          x1="98"
          y1="135"
          x2="122"
          y2="159"
          stroke="#f59e0b"
          strokeWidth="7"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}
