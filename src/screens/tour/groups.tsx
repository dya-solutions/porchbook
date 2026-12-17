// R5 (18 Dec 2026): Groups, written fresh. My groups (a tap opens the group's chat page); Leaders
// start a group (name and purpose) in a panel; founders choose who the Leaders are in another panel.

import { useMemo, useState, type FormEvent } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Plus, UsersRound } from "lucide-react";
import { W } from "@/components/porch/words";
import { setData } from "@/lib/data/store";
import { setLeader, startGroup } from "@/lib/porch/groups";
import { act } from "@/ui/act";
import { CardShapes, EmptyNote, Face, Loaded, Said } from "@/ui/parts";
import { Sheet } from "@/ui/sheet";
import { useMe } from "@/screens/porch/porch-data";
import { freshenGroups, useLeaders, useMyGroups } from "./tour-data";

export function GroupsScreen() {
  const me = useMe();
  const navigate = useNavigate();
  const groups = useMyGroups(me.id, me.seed);
  const [panel, setPanel] = useState<"" | "start" | "leaders">("");
  const open = (id: number) => void navigate({ to: "/groups/$groupId", params: { groupId: String(id) } });

  return (
    <div className="pp-column tr-groups">
      <h1 className="pp-h1">
        <W k="groups.title">Groups</W>
      </h1>
      <p className="pp-lead">
        <W k="groups.intro">Teams growing together in the Lord. Your leader adds you to your group.</W>
      </p>
      <Loaded state={groups} shapes={<CardShapes count={2} label="Opening your groups" />}>
        {(page) => (
          <>
            {page.canStart ? (
              <button type="button" className="ui-btn tr-add" onClick={() => setPanel("start")}>
                <Plus size={18} aria-hidden="true" />
                Start a group
              </button>
            ) : null}
            {page.groups.length === 0 ? (
              <EmptyNote title={page.canStart ? "No groups yet" : "Not in a group yet"}>
                {page.canStart ? <W k="groups.none-leader">You haven&apos;t started a group yet.</W> : <W k="groups.none">You&apos;re not in a group yet. Your leader adds you.</W>}
              </EmptyNote>
            ) : (
              <ul className="tr-group-list">
                {page.groups.map((group) => (
                  <li key={group.id}>
                    <button type="button" className="ui-card tr-group" onClick={() => open(group.id)}>
                      <span className="tr-group-icon" aria-hidden="true">
                        <UsersRound size={22} />
                      </span>
                      <span className="tr-group-words">
                        <span className="tr-group-name">{group.name}</span>
                        <span className="tr-group-purpose">{group.purpose}</span>
                        <span className="tr-group-meta">
                          Led by {group.ownerName} · {group.members} {group.members === 1 ? "member" : "members"}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {page.founder ? (
              <button type="button" className="ui-btn is-quiet pp-wide tr-gap" onClick={() => setPanel("leaders")}>
                Choose who can start groups
              </button>
            ) : null}
          </>
        )}
      </Loaded>
      <Sheet open={panel === "start"} onClose={() => setPanel("")} title="Start a group" tag="groups:start" closeLabel="Cancel">
        {panel === "start" ? <StartGroup onStarted={open} /> : null}
      </Sheet>
      <Sheet open={panel === "leaders"} onClose={() => setPanel("")} title="Who can start groups" tag="groups:leaders" closeLabel="Done">
        {panel === "leaders" ? <Leaders /> : null}
      </Sheet>
    </div>
  );
}

function StartGroup({ onStarted }: { onStarted: (id: number) => void }) {
  const me = useMe();
  const [name, setName] = useState("");
  const [purpose, setPurpose] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  async function start(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setSaid("");
    const result = await act("groups:start", () => startGroup({ data: { ...me.seed, name, purpose } }), "Couldn't start the group. Try again.");
    setBusy(false);
    if (!result.ok) return setSaid(result.error);
    freshenGroups();
    onStarted(result.id);
  }
  return (
    <form className="tr-form" onSubmit={(event) => void start(event)}>
      <label className="pp-field">
        <span className="ui-label">Group name</span>
        <input className="ui-field" value={name} onChange={(event) => setName(event.target.value)} maxLength={40} placeholder="e.g. Kansanga cell" />
      </label>
      <label className="pp-field">
        <span className="ui-label">Its purpose, in a sentence</span>
        <input className="ui-field" value={purpose} onChange={(event) => setPurpose(event.target.value)} maxLength={280} placeholder="e.g. Praying and growing together on Thursdays" />
      </label>
      <Said text={said} bad />
      <button type="submit" className="ui-btn" disabled={busy || !name.trim() || !purpose.trim()}>
        {busy ? "Starting…" : "Start"}
      </button>
    </form>
  );
}

/** Founders mark who the Leaders are (they can start groups). Changes at once; put back if it fails. */
function Leaders() {
  const me = useMe();
  const state = useLeaders(me.id, me.seed, true);
  const [query, setQuery] = useState("");
  const [said, setSaid] = useState("");
  const key = `tour:leaders:${me.id}`;
  const needle = query.trim().toLowerCase();
  const data = state.data;
  const shown = useMemo(() => {
    if (!data) return [];
    const lead = new Set(data.leaders);
    return data.people
      .filter((person) => !needle || person.displayName.toLowerCase().includes(needle))
      .sort((a, b) => Number(lead.has(b.userId)) - Number(lead.has(a.userId)))
      .slice(0, 40);
  }, [data, needle]);

  async function toggle(userId: string, on: boolean) {
    if (!data) return;
    const flip = (yes: boolean) =>
      setData<NonNullable<typeof data>>(key, (old) => {
        const now = old ?? data;
        return { ...now, leaders: yes ? [...now.leaders.filter((id) => id !== userId), userId] : now.leaders.filter((id) => id !== userId) };
      });
    flip(on);
    setSaid("");
    const result = await act("groups:leader", () => setLeader({ data: { userId, on } }), "Couldn't change that. Try again.");
    if (!result.ok) {
      flip(!on);
      setSaid(result.error);
      return;
    }
    freshenGroups();
  }

  return (
    <div className="tr-form">
      <p className="pp-quiet">Leaders can start groups. Tap a name to mark or unmark them.</p>
      <input className="ui-field" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find someone" aria-label="Find someone" />
      <Said text={said} bad />
      <Loaded state={state} shapes={<CardShapes count={2} label="Opening the people" />}>
        {(page) => {
          const lead = new Set(page.leaders);
          return (
            <ul className="tr-leaders">
              {shown.map((person) => {
                const on = lead.has(person.userId);
                return (
                  <li key={person.userId}>
                    <button type="button" className="tr-leader" aria-pressed={on} onClick={() => void toggle(person.userId, !on)}>
                      <Face name={person.displayName} imageUrl={person.imageUrl} id={person.userId} size={36} />
                      <span className="tr-leader-name">{person.displayName}</span>
                      <span className={`ui-chip${on ? " is-on" : ""}`}>{on ? "Leader" : "Mark leader"}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          );
        }}
      </Loaded>
    </div>
  );
}
