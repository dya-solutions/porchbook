import { loadProblem } from "@/lib/auth/connection";
import { W } from "@/components/porch/words";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useCurrentUser } from "@/lib/auth/use-current-user";
import { Avatar, fieldClass, primaryButtonClass } from "@/components/porch/bits";
import { Fault } from "@/components/porch/trouble";
import { listPeople } from "@/lib/porch/api";
import { listLeaders, myGroups, setLeader, startGroup, type PlainGroup } from "@/lib/porch/groups";

/**
 * Groups, kept simple: a leader starts a group and adds the people under him;
 * a member can leave, or the leader can remove them. Nothing else happens inside for now.
 */

type Seed = { displayName: string; email: string | null; imageUrl: string | null };
function seedOf(user: { displayName: string | null; primaryEmail: string | null; profileImageUrl?: string | null } | null): Seed {
  return { displayName: user?.displayName ?? "", email: user?.primaryEmail ?? null, imageUrl: user?.profileImageUrl ?? null };
}
type Person = { userId: string; displayName: string; imageUrl: string | null };

export function GroupsHome({ onOpen }: { onOpen?: (id: string) => void } = {}) {
  const navigate = useNavigate();
  const user = useCurrentUser();
  const [groups, setGroups] = useState<PlainGroup[]>([]);
  const [canStart, setCanStart] = useState(false);
  const [founder, setFounder] = useState(false);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [making, setMaking] = useState(false);
  const [name, setName] = useState("");
  const [purpose, setPurpose] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [showLeaders, setShowLeaders] = useState(false);

  useEffect(() => {
    if (!user?.id) return;
    let cancel = false;
    myGroups({ data: seedOf(user) })
      .then((page) => {
        if (cancel) return;
        setGroups(page.groups);
        setCanStart(page.canStart);
        setFounder(page.founder);
        setStatus("ready");
      })
      .catch(() => {
        if (!cancel) setStatus("error");
      });
    return () => {
      cancel = true;
    };
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  function open(id: number) {
    if (onOpen) onOpen(String(id));
    else void navigate({ to: "/groups/$groupId", params: { groupId: String(id) } });
  }

  async function start(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    const result = await startGroup({ data: { ...seedOf(user), name, purpose } }).catch(() => null);
    setPending(false);
    if (!result?.ok) {
      setError(result?.error ?? "Couldn't start the group. Try again.");
      return;
    }
    open(result.id);
  }

  return (
    <div>
      <h1 className="font-display text-3xl text-ink"><W k="groups.title">Groups</W></h1>
      <p className="mt-1 text-sm text-muted"><W k="groups.intro">Teams growing together in the Lord. Your leader adds you to your group.</W></p>
      {canStart ? (
        <button type="button" className={`${primaryButtonClass} mt-4`} onClick={() => setMaking((value) => !value)}>
          {making ? "Close" : "Start a group"}
        </button>
      ) : null}
      {making ? (
        <form onSubmit={(event) => void start(event)} className="mt-3 grid gap-2 rounded-3xl glass-edge bg-card p-4">
          <input value={name} onChange={(event) => setName(event.target.value)} maxLength={40} placeholder="Group name" className={fieldClass} />
          <input value={purpose} onChange={(event) => setPurpose(event.target.value)} maxLength={280} placeholder="Its purpose, in a sentence" className={fieldClass} />
          <button type="submit" className={primaryButtonClass} disabled={pending || !name.trim() || !purpose.trim()}>
            {pending ? "Starting…" : "Start"}
          </button>
          <Fault text={error} />
        </form>
      ) : null}
      {status === "error" ? <p className="mt-4 text-sm text-muted">{loadProblem("groups")}</p> : null}
      {status === "ready" && groups.length === 0 ? (
        <p className="mt-6 text-sm text-muted">{canStart ? <W k="groups.none-leader">You haven't started a group yet.</W> : <W k="groups.none">You're not in a group yet. Your leader adds you.</W>}</p>
      ) : null}
      <ul className="mt-4 space-y-3">
        {groups.map((group) => (
          <li key={group.id}>
            <button type="button" onClick={() => open(group.id)} className="block w-full rounded-2xl glass-edge bg-black p-4 text-left">
              <span className="block font-semibold text-ink">{group.name}</span>
              <span className="mt-0.5 block text-sm text-muted">{group.purpose}</span>
              <span className="mt-1 block text-xs text-[var(--pb-main)]">
                Led by {group.ownerName} · {group.members} {group.members === 1 ? "member" : "members"}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {founder ? (
        <div className="mt-6">
          {/* 10 Dec 2026: a clear button for admins, not a heading with nothing under it. */}
          <button type="button" className="pb-btn2" style={{ minHeight: 44 }} onClick={() => setShowLeaders((value) => !value)}>
            {showLeaders ? "Done choosing leaders" : "Choose who can start groups"}
          </button>
          {showLeaders ? <LeadersPanel onChanged={() => undefined} /> : null}
        </div>
      ) : null}
    </div>
  );
}

/** The founder marks who the Leaders are (they can start groups). */
function LeadersPanel({ onChanged }: { onChanged: () => void }) {
  const user = useCurrentUser();
  const [people, setPeople] = useState<Person[]>([]);
  const [leaders, setLeaders] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [note, setNote] = useState("");

  useEffect(() => {
    let cancel = false;
    Promise.all([listPeople({ data: seedOf(user) }), listLeaders()])
      .then(([list, lead]) => {
        if (cancel) return;
        setPeople(list.people.map((person) => ({ userId: person.userId, displayName: person.displayName, imageUrl: person.imageUrl ?? null })));
        setLeaders(new Set(lead.leaderIds));
      })
      .catch(() => setNote("Couldn't load people."));
    return () => {
      cancel = true;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const needle = query.trim().toLowerCase();
  const shown = useMemo(() => {
    const rows = people.filter((person) => !needle || person.displayName.toLowerCase().includes(needle));
    return rows.sort((a, b) => Number(leaders.has(b.userId)) - Number(leaders.has(a.userId))).slice(0, 40);
  }, [people, needle, leaders]);

  async function toggle(person: Person) {
    const on = !leaders.has(person.userId);
    const result = await setLeader({ data: { userId: person.userId, on } }).catch(() => null);
    if (!result?.ok) {
      setNote(result?.error ?? "Couldn't change that. Try again.");
      return;
    }
    setLeaders((current) => {
      const next = new Set(current);
      if (on) next.add(person.userId);
      else next.delete(person.userId);
      return next;
    });
    onChanged();
  }

  return (
    <div className="mt-3 rounded-2xl glass-edge bg-black p-4">
      <p className="text-sm text-muted">Leaders can start groups. Tap a name to mark or unmark them.</p>
      <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find someone" className={`${fieldClass} mt-3`} />
      <ul className="mt-3 space-y-1">
        {shown.map((person) => (
          <li key={person.userId}>
            <button type="button" onClick={() => void toggle(person)} className="flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left">
              <Avatar name={person.displayName} imageUrl={person.imageUrl} size="sm" />
              <span className="flex-1 text-sm text-ink">{person.displayName}</span>
              <span className={`text-xs font-bold ${leaders.has(person.userId) ? "text-[var(--pb-main)]" : "text-muted"}`}>{leaders.has(person.userId) ? "Leader" : "Mark leader"}</span>
            </button>
          </li>
        ))}
      </ul>
      <Fault text={note} />
    </div>
  );
}
