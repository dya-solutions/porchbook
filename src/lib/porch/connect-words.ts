// 31 Dec 2026: Connections' limits and words, shared by the screens and the server (connections.server.ts).
export const NOTE_MAX = 200;
export const MESSAGE_MAX = 2000;
export const REQUESTS_PER_DAY = 10;
export const PENDING_MAX = 3;
export const REPORT_REASONS = {
  money: "Scam or asking for money",
  romance: "Unwanted romantic contact",
  harassment: "Harassment",
  fake: "Fake account",
  other: "Something else",
} as const;
export type ReportReason = keyof typeof REPORT_REASONS;
export type Allow = "everyone" | "followed" | "nobody";

/** Why someone can't use Connections ("" when they can). */
export type Why = "" | "no-church" | "no-username" | "no-age" | "minor" | "banned";

export const WHY_WORDS: Record<Exclude<Why, "">, string> = {
  "no-church": "Join a church to connect with others.",
  "no-username": "Pick a username first: it's how people find you in Connections.",
  "no-age": "Say your date of birth first. It keeps Connections for adults only; nobody sees it.",
  minor: "Connections are for people 18 and over.",
  banned: "You can't use Connections. If you think this is a mistake, tell your church's admins.",
};

/** The two people of a connection, in the order the tables keep them. */
export const pair = (a: string, b: string): [string, string] => (a < b ? [a, b] : [b, a]);
