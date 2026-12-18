// R6 (18 Dec 2026): where the top bar's Back goes when a page was opened straight from a link (nothing
// before it in this tab). A page inside a section (an office's team chat, a Manage setting) names its
// parent here, so Back goes one step up (to the office, to Settings), not out of the section.

import { useEffect } from "react";

export type ParentPage = { to: string; params?: Record<string, string>; search?: Record<string, unknown> };

let parent: ParentPage | null = null;

/** The page's parent while the page is showing. */
export function useParentPage(target: ParentPage | null) {
  const key = target ? JSON.stringify(target) : "";
  useEffect(() => {
    const mine = key ? (JSON.parse(key) as ParentPage) : null;
    parent = mine;
    return () => {
      if (parent === mine) parent = null;
    };
  }, [key]);
}

export function parentPage() {
  return parent;
}
