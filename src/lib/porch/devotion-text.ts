/** The English reading out of the devotional page (translations are not shown). */
export function englishOf(html: string) {
  const bodies = [...html.matchAll(/<article data-i="(\d+)"[^>]*>([\s\S]*?)<\/article>/g)];
  const names = [...html.matchAll(/data-pick="(\d+)"[^>]*>([^<]*)</g)];
  const englishAt = names.find((match) => /^english$/i.test(match[2].trim()))?.[1] ?? "0";
  return bodies.find((item) => item[1] === englishAt)?.[2] ?? bodies[0]?.[2] ?? "";
}



