// R6 (18 Dec 2026): Manage → Offices for Lead admins, written fresh: start an office from a template,
// change its name, line and what it offers, put the offices in order, remove one (its conversations and
// documents stay saved). Each office's team and open requests show as counts only.

import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowDown, ArrowUp } from "lucide-react";
import { refreshData } from "@/lib/data/store";
import { useData } from "@/lib/data/use-data";
import { removeOffice, updateOffice } from "@/lib/porch/offices";
import { DESK_ACTIONS, TEMPLATES, deskAdmin, deskCreate, deskMove, deskPeople } from "@/lib/porch/office-desk";
import { act } from "@/ui/act";
import { CardShapes, Chip, EmptyNote, Loaded, Said } from "@/ui/parts";
import { useMe } from "@/screens/porch/porch-data";
import { nothingSaid } from "./office-parts";
import { ActionsPicker } from "./office-team";

type Admin = Extract<Awaited<ReturnType<typeof deskAdmin>>, { ok: true }>;

export function ManageOffices() {
  const me = useMe();
  const admin = useData(me.id ? `offices:admin:${me.id}` : null, () => deskAdmin(), { what: "the offices" });
  const [making, setMaking] = useState(false);
  const [editing, setEditing] = useState("");
  const [asking, setAsking] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState(nothingSaid);

  async function run(where: string, work: () => Promise<{ ok: boolean; error?: string }>, done: string) {
    setBusy(true);
    setSaid(nothingSaid);
    const result = await act(where, work as () => Promise<{ ok: true } | { ok: false; error: string }>, "That didn't go through. Try again.");
    setBusy(false);
    setAsking("");
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    if (done) setSaid({ text: done, bad: false });
    void refreshData("offices:");
  }

  return (
    <div className="mg-offices">
      <p className="pp-lead">Each office has a team and offers members a few plain actions. Requests, documents and team chat are only for each office&apos;s team.</p>
      <Said text={said.text} bad={said.bad} />
      {making ? (
        <NewOffice
          onDone={(name) => {
            setMaking(false);
            if (name) setSaid({ text: `${name} created.`, bad: false });
          }}
        />
      ) : (
        <button type="button" className="ui-btn of-start" onClick={() => setMaking(true)}>
          New office
        </button>
      )}
      <Loaded state={admin} shapes={<CardShapes count={3} label="Opening the offices" />}>
        {(data) =>
          !data.ok ? (
            <EmptyNote title="Offices can't open">{data.error}</EmptyNote>
          ) : !data.offices.length ? (
            making ? null : <EmptyNote title="No offices yet">Create your church&apos;s first office: start from Pastor&apos;s office, Prayer or Welcome.</EmptyNote>
          ) : (
            data.offices.map((office, index) =>
              editing === office.key ? (
                <EditOffice key={office.key} office={office} onDone={(done) => (setEditing(""), done && setSaid({ text: done, bad: false }))} />
              ) : (
                <OfficeCard
                  key={office.key}
                  office={office}
                  lead={data.isLead}
                  first={index === 0}
                  last={index === data.offices.length - 1}
                  busy={busy}
                  asking={asking === office.key}
                  onAsk={(on) => setAsking(on ? office.key : "")}
                  onEdit={() => setEditing(office.key)}
                  onMove={(up) => void run("manage:office-move", () => deskMove({ data: { key: office.key, up } }), "")}
                  onRemove={() => void run("manage:office-remove", () => removeOffice({ data: { key: office.key } }), `${office.name} removed.`)}
                />
              )
            )
          )
        }
      </Loaded>
    </div>
  );
}

function OfficeCard({
  office,
  lead,
  first,
  last,
  busy,
  asking,
  onAsk,
  onEdit,
  onMove,
  onRemove,
}: {
  office: Admin["offices"][number];
  lead: boolean;
  first: boolean;
  last: boolean;
  busy: boolean;
  asking: boolean;
  onAsk: (on: boolean) => void;
  onEdit: () => void;
  onMove: (up: boolean) => void;
  onRemove: () => void;
}) {
  const offers = DESK_ACTIONS.filter((a) => office.actions.includes(a.key)).map((a) => a.name);
  return (
    <div className="ui-card pp-card mg-office">
      <div className="mg-office-top">
        <span className="pp-row-words">
          <span className="pp-row-name">{office.name}</span>
          {office.description ? <span className="pp-row-sub">{office.description}</span> : null}
        </span>
        <span className={`of-tag${office.open ? " is-done" : ""}`}>{office.open} open</span>
      </div>
      <p className="pp-words">
        <b>Team:</b> {office.team.length ? office.team.map((t) => `${t.name} (${t.positionName})`).join(", ") : "nobody yet"}
      </p>
      <p className="pp-hint">Offers: {offers.join(" · ") || "nothing yet"}</p>
      {asking ? (
        <div className="of-confirm" role="alert">
          Remove {office.name}? Members stop seeing it; its conversations and documents stay saved.
          <span className="tr-actions">
            <button type="button" className="ui-btn is-danger" disabled={busy} onClick={onRemove}>
              Yes, remove
            </button>
            <button type="button" className="ui-btn is-quiet" onClick={() => onAsk(false)}>
              Keep it
            </button>
          </span>
        </div>
      ) : (
        <span className="tr-actions">
          <Link to="/offices/$officeKey" params={{ officeKey: office.key }} search={{ member: "", room: "" } as never} className="ui-btn is-quiet pp-small">
            {lead ? "Open (team)" : "Open"}
          </Link>
          <button type="button" className="ui-btn is-quiet pp-small" onClick={onEdit}>
            Edit
          </button>
          <button type="button" className="ui-iconbtn" aria-label={`Move ${office.name} up`} disabled={busy || first} onClick={() => onMove(true)}>
            <ArrowUp size={18} aria-hidden="true" />
          </button>
          <button type="button" className="ui-iconbtn" aria-label={`Move ${office.name} down`} disabled={busy || last} onClick={() => onMove(false)}>
            <ArrowDown size={18} aria-hidden="true" />
          </button>
          <button type="button" className="ui-btn is-quiet pp-small mg-danger-text" onClick={() => onAsk(true)}>
            Remove
          </button>
        </span>
      )}
    </div>
  );
}

function NewOffice({ onDone }: { onDone: (name: string) => void }) {
  const me = useMe();
  const people = useData(me.id ? `offices:people:${me.id}:` : null, () => deskPeople({ data: { key: "" } }), { what: "the church's members" });
  const [template, setTemplate] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [actions, setActions] = useState<string[]>([]);
  const [head, setHead] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState(nothingSaid);
  const choose = (key: string) => {
    const t = TEMPLATES.find((x) => x.key === key);
    setTemplate(key);
    setName(t?.name ?? "");
    setDescription(t?.description ?? "");
    setActions([...(t?.actions ?? ["chat"])]);
  };
  async function create() {
    setBusy(true);
    setSaid(nothingSaid);
    const result = await act("manage:office-create", () => deskCreate({ data: { template, name, description, actions, head } }), "That didn't save. Try again.");
    setBusy(false);
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    void refreshData("offices:");
    onDone(name);
  }
  return (
    <div className="ui-card pp-card pp-form">
      <p className="pp-row-name">New office</p>
      <span className="tr-chips" role="group" aria-label="Start from">
        {TEMPLATES.map((t) => (
          <Chip key={t.key} on={template === t.key} onClick={() => choose(t.key)}>
            {t.key === "custom" ? "Your own" : t.name}
          </Chip>
        ))}
      </span>
      {template ? (
        <>
          <label className="pp-field">
            <span className="ui-label">Name</span>
            <input className="ui-field" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="For example: Youth office" />
          </label>
          <label className="pp-field">
            <span className="ui-label">One-line description</span>
            <input className="ui-field" maxLength={120} value={description} onChange={(e) => setDescription(e.target.value)} />
          </label>
          <ActionsPicker value={actions} onChange={setActions} />
          <label className="pp-field">
            <span className="ui-label">Head of the office</span>
            <select className="ui-field" value={head} onChange={(e) => setHead(e.target.value)}>
              <option value="">Choose later</option>
              {(people.data?.ok ? people.data.people : []).map((p) => (
                <option key={p.userId} value={p.userId}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        </>
      ) : (
        <p className="pp-hint">Start from one of these; you can change everything.</p>
      )}
      <Said text={said.text} bad={said.bad} />
      <span className="tr-actions">
        <button type="button" className="ui-btn" disabled={busy || !template} onClick={() => void create()}>
          {busy ? "Creating…" : "Create office"}
        </button>
        <button type="button" className="ui-btn is-quiet" onClick={() => onDone("")}>
          Cancel
        </button>
      </span>
    </div>
  );
}

function EditOffice({ office, onDone }: { office: { key: string; name: string; description: string; actions: string[] }; onDone: (said: string) => void }) {
  const [name, setName] = useState(office.name);
  const [description, setDescription] = useState(office.description);
  const [actions, setActions] = useState<string[]>(office.actions);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState(nothingSaid);
  async function save() {
    setBusy(true);
    setSaid(nothingSaid);
    const result = await act("manage:office-edit", () => updateOffice({ data: { key: office.key, name, description, actions } }), "That didn't save. Try again.");
    setBusy(false);
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    void refreshData("offices:");
    onDone(`${name} saved.`);
  }
  return (
    <div className="ui-card pp-card pp-form">
      <label className="pp-field">
        <span className="ui-label">Name</span>
        <input className="ui-field" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="pp-field">
        <span className="ui-label">One-line description</span>
        <input className="ui-field" maxLength={120} value={description} onChange={(e) => setDescription(e.target.value)} />
      </label>
      <ActionsPicker value={actions} onChange={setActions} />
      <p className="pp-hint">The team (head, deputy, secretary, members) is set on the office&apos;s own page.</p>
      <Said text={said.text} bad={said.bad} />
      <span className="tr-actions">
        <button type="button" className="ui-btn" disabled={busy} onClick={() => void save()}>
          {busy ? "Saving…" : "Save"}
        </button>
        <button type="button" className="ui-btn is-quiet" onClick={() => onDone("")}>
          Cancel
        </button>
      </span>
    </div>
  );
}
