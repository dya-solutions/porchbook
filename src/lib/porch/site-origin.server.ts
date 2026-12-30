// 24 Dec 2026: the address this request came to (https://porchbook.app, or the test copy), for links
// Porchbook writes into messages (Porch Market's "I'm interested" opens with a link to the post).
import { getRequest } from "@tanstack/react-start/server";

export function siteOrigin(): string {
  return new URL(getRequest().url).origin;
}
