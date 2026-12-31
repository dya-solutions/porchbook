// 31 Dec 2026: what a phone may report being opened, for the daily activity numbers (activity.server.ts).
export const USE_KEYS = ["door:pray", "door:events", "door:groups", "door:serve", "door:feedback", "door:market", "read"] as const;
export type UseKey = (typeof USE_KEYS)[number];

export const USE_NAMES: Record<UseKey, string> = {
  "door:pray": "Pray",
  "door:events": "Events",
  "door:groups": "Groups",
  "door:serve": "Serve",
  "door:feedback": "Feedback",
  "door:market": "Porch Market",
  read: "Read",
};
