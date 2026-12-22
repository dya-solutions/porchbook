// R9 (22 Dec 2026): the pages outside the frame (Questions, Privacy, an invite link, "page not found",
// "Something went wrong"). They open signed in or out, from a link, so each has its own Back and the
// Porchbook logo, in a calm centred column (porch.css section 12).
import type { ReactNode } from "react";
import { ChevronLeft } from "lucide-react";
import { canGoBack } from "@/lib/porch/back-stack";
import { BrandLogo } from "@/ui/brand-logo";

/** Back to where you came from, or Porchbook's start when the page was opened from a link. */
export function goBackOrHome() {
  if (canGoBack()) window.history.back();
  else window.location.assign("/");
}

export function HelpPage({ title, children, back = true, middle = false }: { title?: string; children: ReactNode; back?: boolean; middle?: boolean }) {
  return (
    <main className={`hp-page${middle ? " is-middle" : ""}`}>
      <div className="hp-in">
        {back ? (
          <div className="hp-top">
            <button type="button" className="hp-back" onClick={goBackOrHome}>
              <ChevronLeft size={22} aria-hidden="true" />
              Back
            </button>
          </div>
        ) : null}
        <span className="hp-logo">
          <BrandLogo kind={middle ? "mark" : "tile"} height={middle ? 72 : 30} />
        </span>
        {title ? <h1 className="hp-title">{title}</h1> : null}
        {children}
      </div>
    </main>
  );
}
