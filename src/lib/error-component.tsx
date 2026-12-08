import type { ErrorComponentProps } from "@tanstack/react-router";
import { BrandLogo } from "@/components/porch/brand-logo";

const FALLBACK_MESSAGE = "An unexpected error occurred. Try reloading the page.";

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "string" && error) return error;
  return FALLBACK_MESSAGE;
}

/** Brand sweep (8 Dec 2026): the "Something went wrong" screen in the Porchbook brand, like the "page not found" screen. */
export function AppErrorComponent({ error }: ErrorComponentProps) {
  const message = errorMessage(error);

  return (
    <main className="pb welcome">
      <div className="welcome-in" style={{ justifyContent: "center", alignItems: "center", textAlign: "center", gap: 16 }}>
        <span style={{ color: "var(--pb-main)", display: "flex" }}>
          <BrandLogo kind="mark" height={72} />
        </span>
        <h1 className="pb-ttl" style={{ fontSize: 28 }}>
          Something went wrong
        </h1>
        <p className="pb-quiet" style={{ margin: 0, fontSize: 16, lineHeight: 1.5, maxWidth: 320, overflowWrap: "anywhere" }}>
          {message}
        </p>
        <button type="button" className="pb-btn" style={{ minWidth: 200 }} onClick={() => window.location.reload()}>
          Try again
        </button>
        <a href="/?room=all" className="welcome-link" style={{ fontWeight: 600 }}>
          Go to my porch
        </a>
      </div>
    </main>
  );
}
