// R5 (18 Dec 2026): People, written fresh. Everyone in my church, searchable by name or office; a name
// opens their page. Shows at once from the phone, freshened behind; a problem says so with Try again.

import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { CallButton } from "@/screens/calls/call-button";
import { CardShapes, EmptyNote, Face, Loaded } from "@/ui/parts";
import { useMe } from "@/screens/porch/porch-data";
import { usePeople, type PeopleRow } from "./people-data";

export function PeopleScreen() {
  const me = useMe();
  const people = usePeople(me.id, me.seed);
  const [query, setQuery] = useState("");

  return (
    <div className="pp-column pp-people">
      <h1 className="pp-h1">People</h1>
      <p className="pp-lead">Everyone in your church. A name opens their page.</p>
      <label className="pp-search">
        <Search size={18} aria-hidden="true" />
        <span className="sr-only">Search people</span>
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by name or office" enterKeyHint="search" />
      </label>
      <Loaded state={people} shapes={<CardShapes count={4} label="Opening People" />}>
        {(list) => <PeopleList list={list} query={query} me={me.id} />}
      </Loaded>
    </div>
  );
}

function PeopleList({ list, query, me }: { list: PeopleRow[]; query: string; me: string }) {
  const needle = query.trim().toLowerCase();
  const shown = useMemo(
    () => (needle ? list.filter((person) => `${person.displayName} ${person.offices}`.toLowerCase().includes(needle)) : list),
    [list, needle],
  );
  if (!list.length) return <EmptyNote title="Nobody here yet">When people join your church, they show here.</EmptyNote>;
  if (!shown.length) return <EmptyNote title="No one matches that">Try part of their first name, or an office.</EmptyNote>;
  return (
    <ul className="ui-card pp-list" aria-label="People">
      {shown.map((person) => (
        <li key={person.userId} className="pp-row">
          <Link to="/people/$userId" params={{ userId: person.userId }} className="pp-row-link">
            <Face name={person.displayName} imageUrl={person.imageUrl} id={person.userId} size={44} />
            <span className="pp-row-words">
              <span className="pp-row-name">
                {person.displayName}
                {person.userId === me ? <span className="pp-you"> · you</span> : null}
              </span>
              {person.offices ? <span className="pp-row-sub">{person.offices}</span> : null}
            </span>
          </Link>
          {person.userId === me ? null : (
            <span className="pp-row-calls">
              <CallButton userId={person.userId} name={person.displayName} />
              <CallButton video userId={person.userId} name={person.displayName} />
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}
