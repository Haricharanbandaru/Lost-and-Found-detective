"use client";

import Image from "next/image";
import type { ItemType, PublicItemView } from "@/domain/schemas";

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
            Public Lost &amp; Found Board
          </h2>
          <p className="hint">
            Private details and reporter contact info are never displayed publicly.
          </p>
        </div>

        <div role="group" aria-label="Filter items by report type" className="row-wrap">
          {(["all", "lost", "found"] as const).map((opt) => (
            <button
              key={opt}
              type="button"
              className="btn btn-secondary"
              aria-pressed={filter === opt}
              onClick={() => onFilterChange(opt)}
            >
              {opt === "all" ? "All" : opt === "lost" ? "Lost" : "Found"}
            </button>
          ))}
        </div>
      </div>

      {visible.length === 0 ? (
        <p>No items match this filter yet.</p>
      ) : (
        <ul className="item-list">
          {visible.map((item) => (
            <li key={item.id} className="subcard">
              <div className="row-wrap" style={{ justifyContent: "space-between" }}>
                <strong>
                  [{item.type.toUpperCase()}] {item.title}
                </strong>
                <span className="badge">{item.status.replace("_", " ")}</span>
              </div>

              <p style={{ margin: "0.4rem 0" }}>{item.description}</p>

              {item.imageDataUrl ? (
                <div style={{ margin: "0.5rem 0" }}>
                  <Image
                    src={item.imageDataUrl}
                    alt={`Photo of ${item.title}`}
                    width={160}
                    height={120}
                    unoptimized
                    style={{ objectFit: "cover", borderRadius: "6px", border: "1px solid #cbd5e1" }}
                  />
                </div>
              ) : null}

              <p className="hint">
                Location: {item.location.name} | Time: {new Date(item.occurredAt).toLocaleString()}
              </p>

              {item.attributes ? (
                <p className="hint" style={{ marginTop: "0.25rem" }}>
                  AI Attributes: {item.attributes.category} · {item.attributes.colour} ·{" "}
                  {item.attributes.brand}
                  {item.attributes.marks.length > 0
                    ? ` · Marks: ${item.attributes.marks.join(", ")}`
                    : ""}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
