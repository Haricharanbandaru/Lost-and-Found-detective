import Image from "next/image";
import type { PublicItemView } from "@/domain/schemas";
import { CategoryIcon } from "./CategoryIcon";

function CaseFileMedia({ item }: { item: PublicItemView }) {
  return (
    <div className="case-card-media">
      {item.imageDataUrl ? (
        <Image
          src={item.imageDataUrl}
          alt={`Photo of ${item.title}`}
          width={340}
          height={164}
          unoptimized
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
      ) : (
        <div style={{ textAlign: "center" }}>
          <CategoryIcon
            category={item.attributes?.category}
            width={52}
            height={52}
            aria-hidden="true"
          />
          <div className="hint" style={{ fontSize: "0.75rem", marginTop: "0.25rem" }}>
            {item.attributes?.category ?? "evidence"}
          </div>
        </div>
      )}
    </div>
  );
}

function CaseFileMeta({ item }: { item: PublicItemView }) {
  return (
    <div style={{ marginTop: "auto", paddingTop: "0.45rem" }}>
      <div className="meta-row">
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <path d="M12 21s-7-6.2-7-11.5a7 7 0 1 1 14 0C19 14.8 12 21 12 21z" />
          <circle cx="12" cy="9.5" r="2.5" />
        </svg>
        <span>{item.location.name}</span>
      </div>
      <div className="meta-row" style={{ marginTop: "0.2rem" }}>
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </svg>
        <time dateTime={item.occurredAt} suppressHydrationWarning>
          {new Date(item.occurredAt).toLocaleString()}
        </time>
      </div>
    </div>
  );
}

export function CaseFileCard({ item }: { item: PublicItemView }) {
  const shortCaseCode = item.id.slice(-6).toUpperCase();
  return (
    <li className="case-card">
      <div className="case-tab">
        <span className="case-file-id">CASE #{shortCaseCode}</span>
        <span
          className={`case-stamp ${item.type === "lost" ? "case-stamp-lost" : "case-stamp-found"}`}
        >
          {item.type}
        </span>
      </div>
      <CaseFileMedia item={item} />
      <div className="case-card-body">
        <div className="row-wrap" style={{ justifyContent: "space-between" }}>
          <span className="badge badge-info">{item.status.replace("_", " ")}</span>
        </div>
        <h3 style={{ margin: "0.15rem 0", fontSize: "1.02rem" }}>{item.title}</h3>
        <p style={{ margin: 0, fontSize: "0.9rem" }}>{item.description}</p>
        <CaseFileMeta item={item} />
        {item.attributes ? (
          <p className="hint" style={{ marginTop: "0.2rem" }}>
            {item.attributes.category} · {item.attributes.colour} · {item.attributes.brand}
            {item.attributes.marks.length > 0 ? ` · ${item.attributes.marks.join(", ")}` : ""}
          </p>
        ) : null}
      </div>
    </li>
  );
}
