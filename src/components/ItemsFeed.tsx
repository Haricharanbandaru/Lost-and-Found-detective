"use client";

import type { ItemType, PublicItemView } from "@/domain/schemas";
import { CaseFileCard } from "./CaseFileCard";

interface ItemsFeedProps {
  items: PublicItemView[];
  filter: "all" | ItemType;
  onFilterChange: (next: "all" | ItemType) => void;
}

export function ItemsFeed({ items, filter, onFilterChange }: ItemsFeedProps) {
  const visible = filter === "all" ? items : items.filter((item) => item.type === filter);

  return (
    <section aria-labelledby="public-feed-heading" className="card" style={{ marginTop: "1.5rem" }}>
      <div className="row-wrap" style={{ justifyContent: "space-between", marginBottom: "1rem" }}>
        <div>
          <h2 id="public-feed-heading" style={{ margin: 0 }}>
            Public Case Files
          </h2>
          <p className="hint">
            Private details and reporter contact info are sealed and never displayed publicly.
          </p>
        </div>

        <div role="group" aria-label="Filter items by report type" className="row-wrap">
          {(["all", "lost", "found"] as const).map((opt) => (
            <button
              key={opt}
              type="button"
              className="btn btn-secondary btn-sm"
              aria-pressed={filter === opt}
              onClick={() => onFilterChange(opt)}
            >
              {opt === "all" ? "All" : opt === "lost" ? "Lost" : "Found"}
            </button>
          ))}
        </div>
      </div>

      {visible.length === 0 ? (
        <div className="subcard">
          <p style={{ margin: 0, fontWeight: 600 }}>No case files match this filter.</p>
          <p className="hint" style={{ marginTop: "0.25rem" }}>
            Try switching the filter to &ldquo;All&rdquo; or submit a new report above.
          </p>
        </div>
      ) : (
        <ul className="items-grid">
          {visible.map((item) => (
            <CaseFileCard key={item.id} item={item} />
          ))}
        </ul>
      )}
    </section>
  );
}
