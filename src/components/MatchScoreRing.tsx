interface MatchScoreRingProps {
  score: number;
  reasons: string[];
}

export function MatchScoreRing({ score, reasons }: MatchScoreRingProps) {
  const pct = Math.max(0, Math.min(100, Math.round(score * 100)));
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - pct / 100);

  return (
    <div className="match-meter-row">
      <div
        className="match-ring-wrap"
        role="img"
        aria-label={`Overall match confidence ${pct} percent`}
      >
        <svg viewBox="0 0 84 84" className="match-ring-svg">
          <circle cx="42" cy="42" r={radius} className="match-ring-track" />
          <circle
            cx="42"
            cy="42"
            r={radius}
            className="match-ring-fill"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
          />
        </svg>
        <div className="match-ring-label">
          <strong>{pct}%</strong>
          <span>Match</span>
        </div>
      </div>

      <div className="reason-chips-wrap">
        <span className="hint" style={{ display: "block", marginBottom: "0.35rem" }}>
          Evidence signals:
        </span>
        <ul className="reason-chips" aria-label="Match reasons">
          {reasons.map((reason) => (
            <li key={reason} className="reason-chip">
              {reason}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
