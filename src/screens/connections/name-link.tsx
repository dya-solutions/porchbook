// 31 Dec 2026 (JT): a "@username" on the Public porch (a comment, a reaction) opens that person in
// Connections. Anything else ("A Porchbook member", "A former member") stays plain words.
import { Link } from "@tanstack/react-router";

export function NameLink({ name }: { name: string }) {
  const match = /^@([A-Za-z0-9._-]{2,40})$/.exec(name.trim());
  if (!match) return <>{name}</>;
  return (
    <Link to="/connections/$username" params={{ username: match[1] }} className="cx-name-link" onClick={(event) => event.stopPropagation()}>
      {name}
    </Link>
  );
}
