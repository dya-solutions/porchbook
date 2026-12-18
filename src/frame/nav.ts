// R1 (16 Dec 2026): where things are in Porchbook: the main tabs, what each screen is called in the top
// bar, and where Back goes when a page was opened straight from an alert or a link (UX-RULES.md rule 1).

export const MAIN_TABS = [
  { to: "/", label: "Porch", icon: "porch", match: (path: string) => path === "/" || path === "/presence" },
  { to: "/next", label: "Tour", icon: "tour", match: (path: string) => path === "/next" || path.startsWith("/next/") },
  { to: "/offices", label: "Offices", icon: "offices", match: (path: string) => path.startsWith("/offices") },
  { to: "/read", label: "Read", icon: "read", match: (path: string) => path === "/read" || path.startsWith("/read/") || path === "/read-books" },
  { to: "/messages", label: "Chat", icon: "chat", match: (path: string) => path.startsWith("/messages") },
] as const;

/** Screens rebuilt on the new foundation (REBUILD-PLAN.md): no old-screen adapter around them. R2: the Porch. */
export function isRebuilt(pathname: string) {
  return (
    pathname === "/" ||
    pathname === "/find" ||
    pathname.startsWith("/porch/") ||
    pathname.startsWith("/public/") ||
    // R3: Chat, its conversations and group conversations (the groups list itself is R5).
    pathname === "/messages" ||
    pathname.startsWith("/messages/") ||
    /^\/groups\/[^/]+$/.test(pathname) ||
    // R4: Read (the Bible, the devotional, church books, My notebook, Manage books).
    pathname === "/read" ||
    pathname.startsWith("/read/") ||
    pathname === "/read-books" ||
    // R5: People, profiles, My details, who is on the porch, the Tour doors, Events, Serve and Groups.
    pathname === "/people" ||
    pathname.startsWith("/people/") ||
    pathname === "/my-details" ||
    pathname === "/presence" ||
    pathname === "/next" ||
    pathname.startsWith("/next/") ||
    pathname === "/groups" ||
    // R6: Offices, Church leaders, Manage, Invite, Platform, Prayer music (Start a porch has no frame).
    pathname === "/offices" ||
    pathname.startsWith("/offices/") ||
    pathname === "/leaders" ||
    pathname === "/manage" ||
    pathname === "/invite" ||
    pathname === "/platform" ||
    pathname === "/prayer-music" ||
    pathname === "/calls"
  );
}

/** "Refresh Porchbook" on Your account asks the frame to refresh. */
export const REFRESH_EVENT = "porch-refresh-app";

/** The five main tabs (no Back arrow there unless a panel is open). */
export function onMainTab(pathname: string) {
  return pathname === "/" || pathname === "/next" || pathname === "/offices" || pathname === "/read" || pathname === "/messages";
}

/** Where Back goes when a page was opened straight (from an alert or a link) with nothing before it. */
export function parentOf(pathname: string) {
  if (pathname.startsWith("/messages/")) return "/messages";
  if (pathname.startsWith("/people/")) return "/people";
  if (pathname.startsWith("/groups/")) return "/groups";
  if (pathname.startsWith("/offices/")) return "/offices";
  if (pathname.startsWith("/porch/")) return "/find";
  if (pathname === "/groups" || pathname === "/calls") return "/messages";
  if (pathname === "/leaders") return "/groups";
  if (pathname.startsWith("/read/notebook/")) return "/read/notebook";
  if (pathname === "/read-books" || pathname.startsWith("/read/")) return "/read";
  if (pathname === "/prayer-music") return "/next";
  if (pathname.startsWith("/next/events/")) return "/next/events";
  if (pathname.startsWith("/next/")) return "/next";
  return "/";
}

const NAMES: [test: (path: string) => boolean, name: string][] = [
  [(p) => p === "/", "Your porch"],
  [(p) => p === "/manage", "Manage"],
  [(p) => p === "/calls", "Calls"],
  [(p) => p === "/next", "Tour"],
  [(p) => p.startsWith("/next/events"), "Events"],
  [(p) => p === "/next/serve", "Serve"],
  [(p) => p.startsWith("/offices"), "Offices"],
  [(p) => p === "/read", "Read"],
  [(p) => p === "/read/bible", "Bible"],
  [(p) => p === "/read/devotional", "Today's devotional"],
  [(p) => p.startsWith("/read/notebook"), "My notebook"],
  [(p) => p.startsWith("/read/book/"), "Church book"],
  [(p) => p === "/read-books", "Manage books"],
  [(p) => p === "/prayer-music", "Prayer music"],
  [(p) => p.startsWith("/messages"), "Chat"],
  [(p) => p.startsWith("/people"), "People"],
  [(p) => p.startsWith("/groups"), "Groups"],
  [(p) => p === "/invite", "Invite"],
  [(p) => p === "/platform", "Platform"],
  [(p) => p === "/my-details", "My details"],
  [(p) => p === "/presence", "On the porch now"],
  [(p) => p === "/leaders", "Church leaders"],
  [(p) => p === "/privacy", "Privacy"],
  [(p) => p === "/faq", "Help"],
  [(p) => p === "/find" || p.startsWith("/porch/"), "Find porches"],
  [(p) => p.startsWith("/public/"), "Public porch"],
  [(p) => p === "/start", "Start a porch"],
];

/** What the top bar says under the church's name. Your own page is "You". */
export function screenName(pathname: string, me = "") {
  if (me && pathname === `/people/${me}`) return "You";
  return NAMES.find(([test]) => test(pathname))?.[1] ?? "Your porch";
}
