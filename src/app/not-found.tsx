import Link from "next/link";

export default function NotFoundPage() {
  return (
    <main id="main-content" className="container">
      <section
        aria-labelledby="not-found-heading"
        className="card"
        style={{ maxWidth: "40rem", margin: "2rem auto" }}
      >
        <span className="badge badge-warning">404 — Case Not Found</span>
        <h1 id="not-found-heading" style={{ marginTop: "0.75rem", marginBottom: "0.5rem" }}>
          This case file could not be located
        </h1>
        <p className="hint" style={{ marginBottom: "1.25rem" }}>
          The page or item record you requested does not exist or may have moved.
        </p>
        <Link href="/" className="btn btn-primary">
          Return to Lost &amp; Found Detective
        </Link>
      </section>
    </main>
  );
}
