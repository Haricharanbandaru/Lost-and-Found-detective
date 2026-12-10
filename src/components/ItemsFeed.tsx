"use client";

import Image from "next/image";
import type { ItemType, PublicItemView } from "@/domain/schemas";
import { CategoryIcon } from "./CategoryIcon";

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
          <p style={{ margin: 0, fontWeight: 600 }}>No reports found for this filter.</p>
          <p className="hint" style={{ marginTop: "0.25rem" }}>
            Try switching the filter to &ldquo;All&rdquo; or submit a new report above.
          </p>
        </div>
      ) : (
        <ul className="items-grid">
          {visible.map((item) => (
            <li key={item.id} className="item-card">
              <div className="item-card-media">
                {item.imageDataUrl ? (
                  <Image
                    src={item.imageDataUrl}
                    alt={`Photo of ${item.title}`}
                    width={320}
                    height={148}
                    unoptimized
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                ) : (
                  <div style={{ textAlign: "center" }}>
                    <CategoryIcon
                      category={item.attributes?.category}
                      width={44}
                      height={44}
                      aria-hidden="true"
                    />
                    <div className="hint" style={{ fontSize: "0.75rem", marginTop: "0.25rem" }}>
                      {item.attributes?.category ?? "item"}
                    </div>
                  </div>
                )}
              </div>

              <div className="item-card-body">
                <div className="row-wrap" style={{ justifyContent: "space-between" }}>
                  <span className={`badge ${item.type === "lost" ? "badge-lost" : "badge-found"}`}>
                    {item.type.toUpperCase()}
                  </span>
                  <span className="badge">{item.status.replace("_", " ")}</span>
                </div>

                <h3 style={{ margin: "0.15rem 0", fontSize: "1rem" }}>{item.title}</h3>
                <p style={{ margin: 0, fontSize: "0.9rem" }}>{item.description}</p>

                <p className="hint" style={{ marginTop: "auto", paddingTop: "0.4rem" }}>
                  {item.location.name} ·{" "}
                  <time dateTime={item.occurredAt} suppressHydrationWarning>
                    {new Date(item.occurredAt).toLocaleString()}
                  </time>
                </p>

                {item.attributes ? (
                  <p className="hint">
                    {item.attributes.category} · {item.attributes.colour} · {item.attributes.brand}
                    {item.attributes.marks.length > 0
                      ? ` · ${item.attributes.marks.join(", ")}`
                      : ""}
                  </p>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
