// R6 (18 Dec 2026): Manage → Settings → Admins (and a ministry's Admin team), written fresh. Every admin
// and their level; a Lead admin adds, changes and removes them, and hands over Lead by making someone
// else Lead admin. A porch always keeps at least one Lead admin (the server makes sure).

import { useState } from "react";
import { refreshData } from "@/lib/data/store";
import { useData } from "@/lib/data/use-data";
import { addAdmin, adminCandidates, listAdmins, removeAdmin, setAdminLevel, type AdminRow, type Level } from "@/lib/porch/admin-levels";
import { act } from "@/ui/act";
import { CardShapes, EmptyNote, Loaded, Said } from "@/ui/parts";
import { useFind } from "@/ui/find";
import { useMe } from "@/screens/porch/porch-data";

type Data = Extract<Awaited<ReturnType<typeof listAdmins>>, { ok: true }>;
type Levels = Data["levels"];

export function AdminsPanel() {
  const me = useMe();
  const admins = useData(me.id ? `manage:admins:${me.id}` : null, () => listAdmins(), { what: "the admins" });
  return (
    <Loaded state={admins} shapes={<CardShapes count={3} label="Opening the admins" />}>
      {(data) => (data.ok ? <Admins data={data} /> : <EmptyNote title="The admins can't open">{data.error}</EmptyNote>)}
    </Loaded>
  );
}

function Admins({ data }: { data: Data }) {
  const [editing, setEditing] = useState("");
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState({ text: "", bad: false });
  const levelName = (key: string) => data.levels.find((l) => l.key === key)?.name ?? key;

  async function run(work: () => Promise<{ ok: boolean; error?: string }>, done: string) {
    setBusy(true);
    setSaid({ text: "", bad: false });
    const result = await act("manage:admins", work as () => Promise<{ ok: true } | { ok: false; error: string }>, "That didn't go through. Try again.");
    setBusy(false);
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    setEditing("");
    setSaid({ text: done, bad: false });
    void refreshData("manage:");
  }

  return (
    <>
      <p className="pp-lead">
        {data.porch.name}&apos;s admins and what each can do.
        {data.canManage ? " As a Lead admin you can add, change and remove them." : " Only a Lead admin can change them."}
      </p>
      <ul className="ui-card pp-list">
        {data.admins.map((person: AdminRow) => (
          <li key={person.userId} className="mg-admin">
            <div className="pp-row">
              <span className="pp-row-words">
                <span className="pp-row-name">
                  {person.name}
                  {person.you ? <span className="pp-you"> (you)</span> : null}
                </span>
                <span className="pp-row-sub">
                  {levelName(person.level)}
                  {person.startedIt ? " · started the porch" : ""}
                </span>
              </span>
              {data.canManage ? (
                <button type="button" className="ui-btn is-quiet pp-small" aria-expanded={editing === person.userId} onClick={() => setEditing(editing === person.userId ? "" : person.userId)}>
                  {editing === person.userId ? "Close" : "Change"}
                </button>
              ) : null}
            </div>
            {editing === person.userId ? (
              <div className="mg-admin-edit">
                <LevelPick levels={data.levels} value={person.level} label={`${person.name}'s level`} onPick={(level) => level !== person.level && void run(() => setAdminLevel({ data: { userId: person.userId, level } }), `${person.name} is now ${levelName(level)}.`)} disabled={busy} />
                <button type="button" className="ui-btn is-quiet mg-danger-text" disabled={busy} onClick={() => void run(() => removeAdmin({ data: { userId: person.userId } }), `${person.name} is no longer an admin.`)}>
                  {person.you ? "Stop being an admin" : "Remove as admin"}
                </button>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      <Said text={said.text} bad={said.bad} />
      {data.canManage ? (
        adding ? (
          <AddAdmin
            church={data.porch.kind === "church"}
            levels={data.levels}
            onDone={(text) => {
              setAdding(false);
              if (text) {
                setSaid({ text, bad: false });
                void refreshData("manage:");
              }
            }}
          />
        ) : (
          <button type="button" className="ui-btn of-start" onClick={() => setAdding(true)}>
            Add an admin
          </button>
        )
      ) : null}
      <div className="ui-card pp-card">
        <span className="ui-label">The levels</span>
        {data.levels.map((level) => (
          <p key={level.key} className="pp-words">
            <b>{level.name}:</b> <span className="pp-quiet">{level.does}</span>
          </p>
        ))}
        {data.porch.kind === "church" ? (
          <p className="pp-words">
            <b>Office head:</b> <span className="pp-quiet">set on each office; sees only their own office, and the details of people who contacted it.</span>
          </p>
        ) : null}
      </div>
    </>
  );
}

function LevelPick({ levels, value, label, onPick, disabled = false }: { levels: Levels; value: string; label: string; onPick: (level: Level) => void; disabled?: boolean }) {
  return (
    <div className="mg-levels" role="radiogroup" aria-label={label}>
      {levels.map((level) => (
        <button key={level.key} type="button" role="radio" aria-checked={value === level.key} disabled={disabled} className={`ui-card mg-level-pick${value === level.key ? " is-on" : ""}`} onClick={() => onPick(level.key)}>
          <span className="pp-row-name">{level.name}</span>
          <span className="pp-row-sub">{level.does}</span>
        </button>
      ))}
    </div>
  );
}

function AddAdmin({ church, levels, onDone }: { church: boolean; levels: Levels; onDone: (text: string) => void }) {
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState<{ userId: string; name: string } | null>(null);
  const [level, setLevel] = useState<Level>(church ? "moderator" : "public_editor");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const me = useMe();
  const search = useFind(`admins:${me.id}`, query, (words) => adminCandidates({ data: { query: words } }), "the members");
  const found = search.query ? (search.data ?? []) : [];
  async function save() {
    if (!chosen) return;
    setBusy(true);
    setSaid("");
    const result = await act("manage:add-admin", () => addAdmin({ data: { userId: chosen.userId, level } }), "That didn't go through. Try again.");
    setBusy(false);
    if (!result.ok) return setSaid(result.error);
    onDone(`${chosen.name} is now ${levels.find((l) => l.key === level)?.name ?? "an admin"}.`);
  }
  return (
    <div className="ui-card pp-card pp-form">
      <span className="pp-row-name">Add an admin</span>
      {chosen ? (
        <p className="pp-words">
          <b>{chosen.name}</b>{" "}
          <button type="button" className="pp-link" onClick={() => setChosen(null)}>
            Change
          </button>
        </p>
      ) : (
        <>
          <input className="ui-field" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={church ? "Find a member by name" : "Find someone by username"} autoCapitalize="none" aria-label={church ? "Find a member by name" : "Find someone by username"} />
          {found.length ? (
            <div className="ui-card pp-menu">
              {found.map((person) => (
                <button key={person.userId} type="button" className="pp-menu-row" onClick={() => setChosen(person)}>
                  <span className="pp-menu-words">
                    <span className="pp-menu-name">{person.name}</span>
                    {person.username && church ? <span className="pp-menu-hint">@{person.username}</span> : null}
                  </span>
                </button>
              ))}
            </div>
          ) : null}
          {search.problem ? <Said text={search.problem} bad /> : null}
          {search.query && search.data && !found.length ? <p className="pp-hint">{church ? "No member by that name (only members can be admins)." : "No account with that username."}</p> : null}
        </>
      )}
      <LevelPick levels={levels} value={level} label="Level" onPick={setLevel} />
      <Said text={said} bad />
      <span className="tr-actions">
        <button type="button" className="ui-btn" disabled={!chosen || busy} onClick={() => void save()}>
          Add
        </button>
        <button type="button" className="ui-btn is-quiet" onClick={() => onDone("")}>
          Cancel
        </button>
      </span>
    </div>
  );
}
