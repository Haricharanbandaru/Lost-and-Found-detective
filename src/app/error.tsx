"use client";

import Link from "next/link";

export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main id="main-content" className="container">
      <section
        aria-labelledby="error-page-heading"
        className="card"
        style={{ maxWidth: "40rem", margin: "2rem auto" }}
      >
        <span className="badge badge-lost">Investigation Interrupted</span>
        <h1 id="error-page-heading" style={{ marginTop: "0.75rem", marginBottom: "0.5rem" }}>
          Something went wrong while loading this page
        </h1>
        <p className="hint" style={{ marginBottom: "1.25rem" }}>
          We encountered an unexpected issue. Your stored case data remains safe and no private
          details were exposed.
        </p>
        <div className="row-wrap">
          <button type="button" className="btn btn-primary" onClick={reset}>
            Try again
          </button>
          <Link href="/" className="btn btn-secondary">
            Return to board
          </Link>
        </div>
      </section>
    </main>
  );
}
