// R6 (18 Dec 2026): the office team's private part, written fresh: the requests inbox, one request
// (reply, note for the team, confirm, suggest another time, who's handling it), team chat, the
// documents folder and its comments, the team itself, and the head's settings. Members never see any
// of it (the server checks every step: office-desk.ts).

import { useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { FileText } from "lucide-react";
import { refreshData, setData } from "@/lib/data/store";
import { useData } from "@/lib/data/use-data";
import { upAnswer, uploadDirect } from "@/lib/porch/direct-upload";
import {
  DESK_ACTIONS,
  POSITIONS,
  POSITION_DOES,
  POSITION_NAMES,
  apptTime,
  deskAnswer,
  deskAssign,
  deskComments,
  deskDocDelete,
  deskDocs,
  deskInbox,
  deskPeople,
  deskRequest,
  deskSetTeam,
  deskSettings,
  deskTeamChat,
  requestTitle,
  type InboxFilter,
  type Position,
} from "@/lib/porch/office-desk";
import { act } from "@/ui/act";
import { CardShapes, Chip, EmptyNote, Face, Loaded, Said } from "@/ui/parts";
import { useMe } from "@/screens/porch/porch-data";
import { OfficeHead, StatusTag, Steps, Thread, TimePick, WriteBox, nothingSaid, sizeOf, when, useWritingPage } from "./office-parts";
import type { OfficeData, OfficeHome } from "./offices";

const FILTERS: { key: InboxFilter; name: string }[] = [
  { key: "new", name: "New" },
  { key: "mine", name: "Assigned to me" },
  { key: "open", name: "All open" },
  { key: "done", name: "Done" },
];

const first = (name: string) => name.split(" ")[0] || name;

/** The team's requests: New / Assigned to me / All open / Done. Kept fresh while it's on screen. */
export function TeamInbox({ officeKey }: { officeKey: string }) {
  const me = useMe();
  const [filter, setFilter] = useState<InboxFilter>("new");
  const inbox = useData(me.id ? `offices:inbox:${me.id}:${officeKey}:${filter}` : null, () => deskInbox({ data: { key: officeKey, filter } }), { live: 30_000, liveHidden: 0, what: "the requests" });
  return (
    <div className="ui-card of-inbox">
      <div className="of-inbox-top">
        <span className="pp-row-name">Requests</span>
        <span className="tr-chips" role="group" aria-label="Show">
          {FILTERS.map((f) => (
            <Chip key={f.key} on={filter === f.key} onClick={() => setFilter(f.key)}>
              {f.name}
              {inbox.data?.ok ? ` ${inbox.data.counts[f.key]}` : ""}
            </Chip>
          ))}
        </span>
      </div>
      <Loaded state={inbox} shapes={<CardShapes count={2} label="Opening the requests" />}>
        {(data) =>
          !data.ok ? (
            <p className="pp-quiet">{data.error}</p>
          ) : !data.requests.length ? (
            <p className="pp-quiet of-empty">Nothing here.</p>
          ) : (
            <div className="of-reqs">
              {data.requests.map((r) => (
                <Link key={r.id} to="/offices/$officeKey" params={{ officeKey }} search={{ member: "", room: "", request: r.id } as never} className="of-req">
                  <span className="of-req-top">
                    <span className="pp-row-name">{r.memberName}</span>
                    <small>{when(r.lastAt)}</small>
                  </span>
                  <span className="pp-row-sub">
                    {r.roomName}
                    {r.subject ? ` · ${r.subject}` : ""}
                    {r.prefTime ? ` · ${apptTime(r.prefTime)}` : ""}
                  </span>
                  <span className="of-req-low">
                    <span className="of-clip">{r.lastBody}</span>
                    {r.assignedName ? <span className="of-tag">{r.assignedName} is handling this</span> : null}
                    <StatusTag status={r.status} />
                  </span>
                </Link>
              ))}
            </div>
          )
        }
      </Loaded>
    </div>
  );
}

/** One request, for the team. */
export function TeamRequest({ officeKey, id, home }: { officeKey: string; id: number; home: OfficeHome }) {
  useWritingPage();
  const me = useMe();
  const request = useData(me.id ? `offices:request:${me.id}:${officeKey}:${id}` : null, () => deskRequest({ data: { key: officeKey, id } }), { live: 30_000, liveHidden: 0, what: "the request" });
  const [body, setBody] = useState("");
  const [time, setTime] = useState("");
  const [suggesting, setSuggesting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState(nothingSaid);

  async function answer(how: "reply" | "note" | "confirm" | "suggest") {
    setBusy(true);
    setSaid(nothingSaid);
    const result = await act("offices:answer", () => deskAnswer({ data: { key: officeKey, id, body, how, time } }), "That didn't go through. Try again.");
    setBusy(false);
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    setBody("");
    setTime("");
    setSuggesting(false);
    setSaid({ text: how === "note" ? "Note added: only the team sees it." : how === "confirm" ? "Confirmed. The member is told." : how === "suggest" ? "Suggested. The member can accept it." : "Sent to the member.", bad: false });
    void refreshData("offices:");
  }

  async function assign(to: string) {
    setSaid(nothingSaid);
    const result = await act("offices:assign", () => deskAssign({ data: { key: officeKey, id, to } }), "That didn't go through. Try again.");
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    void refreshData("offices:");
  }

  return (
    <Loaded state={request} shapes={<CardShapes count={2} label="Opening the request" />}>
      {(data) => {
        if (!data.ok) {
          return (
            <>
              <OfficeHead title="Request" back={home} />
              <EmptyNote title="This request can't open">{data.error}</EmptyNote>
            </>
          );
        }
        const r = data.request;
        const assigned = data.team.find((t) => t.userId === r.assignedTo);
        return (
          <>
            <OfficeHead title={r.memberName} back={home}>
              <p className="pp-lead">
                {requestTitle(r.room)}
                {r.subject ? ` · ${r.subject}` : ""}
              </p>
            </OfficeHead>
            <Steps status={r.status} room={r.room} />
            {r.room === "appoint" ? (
              <p className={`ui-card of-note${r.status === "confirmed" ? " is-done" : ""}`} role="status">
                {r.status === "confirmed" ? (
                  <>
                    Confirmed: <b>{apptTime(r.prefTime)}</b>
                  </>
                ) : r.offerTime ? (
                  <>
                    You suggested <b>{apptTime(r.offerTime)}</b>. Waiting for {first(r.memberName)} to answer.
                  </>
                ) : (
                  <>
                    {first(r.memberName)} asks for <b>{apptTime(r.prefTime)}</b>.
                  </>
                )}
              </p>
            ) : null}
            <div className="ui-card pp-card">
              {data.can.assign ? (
                <label className="pp-field">
                  <span className="ui-label">Who&apos;s handling it</span>
                  <select className="ui-field" value={r.assignedTo ?? ""} onChange={(e) => void assign(e.target.value)}>
                    <option value="">Nobody yet</option>
                    {data.team.map((t) => (
                      <option key={t.userId} value={t.userId}>
                        {t.name} ({t.positionName})
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <p className="pp-words">{assigned ? `${assigned.name} is handling this.` : "Not assigned yet."}</p>
              )}
            </div>
            <Thread messages={data.messages.map((m) => ({ id: m.id, name: m.authorName, body: m.body, at: m.at, note: m.internal }))} empty="No messages yet." />
            {data.can.answer ? (
              <div className="ui-card pp-card of-answer">
                <textarea className="ui-field of-area" maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} placeholder={suggesting ? "Note for the member (optional)…" : "Write a reply, or a note for the team…"} aria-label="Your answer" />
                {suggesting ? <TimePick value={time} onChange={setTime} dayLabel="Suggested day" timeLabel="Suggested time" /> : null}
                <Said text={said.text} bad={said.bad} />
                <span className="tr-actions">
                  <button type="button" className="ui-btn" disabled={busy || !body.trim()} onClick={() => void answer("reply")}>
                    Reply to {first(r.memberName)}
                  </button>
                  {r.status !== "confirmed" && !suggesting && (r.room === "letter" || (r.room === "appoint" && !r.offerTime)) ? (
                    <button type="button" className="ui-btn" disabled={busy} onClick={() => void answer("confirm")}>
                      {r.room === "appoint" ? `Confirm ${apptTime(r.prefTime)}` : "Confirm"}
                    </button>
                  ) : null}
                  {r.room === "appoint" && r.status !== "confirmed" && !r.offerTime ? (
                    suggesting ? (
                      <>
                        <button type="button" className="ui-btn" disabled={busy || !time} onClick={() => void answer("suggest")}>
                          Suggest this time
                        </button>
                        <button type="button" className="ui-btn is-quiet" onClick={() => (setSuggesting(false), setTime(""))}>
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button type="button" className="ui-btn is-quiet" disabled={busy} onClick={() => setSuggesting(true)}>
                        Suggest another time
                      </button>
                    )
                  ) : null}
                  <button type="button" className="ui-btn is-quiet" disabled={busy || !body.trim()} onClick={() => void answer("note")}>
                    Add a note for the team
                  </button>
                </span>
                <p className="pp-hint">Notes for the team are only for the team; the member never sees them.</p>
              </div>
            ) : (
              <>
                <Said text={said.text} bad={said.bad} />
                <p className="pp-hint">You can read this request. Answering is for the head, deputy and secretary, or whoever it&apos;s assigned to.</p>
              </>
            )}
          </>
        );
      }}
    </Loaded>
  );
}

/** The team's own chat, kept fresh every 15 seconds while it's on screen. */
export function TeamChat({ officeKey, name, home }: { officeKey: string; name: string; home: OfficeHome }) {
  useWritingPage();
  const me = useMe();
  const dataKey = `offices:chat:${me.id}:${officeKey}`;
  const chat = useData(me.id ? dataKey : null, () => deskTeamChat({ data: { key: officeKey, body: "" } }), { live: 15_000, what: "the team chat" });
  return (
    <>
      <OfficeHead title={`${name} · Team`} back={home}>
        <p className="pp-lead">A private chat for the office team only.</p>
      </OfficeHead>
      <Loaded state={chat} shapes={<CardShapes count={2} label="Opening the team chat" />}>
        {(data) => (data.ok ? <Thread scroll messages={data.messages} empty="No messages yet. Say hello to the team." /> : <EmptyNote title="The team chat can't open">{data.error}</EmptyNote>)}
      </Loaded>
      <WriteBox
        label="Message the team"
        placeholder="Message the team…"
        send={async (body) => {
          const result = await act("offices:team-chat", () => deskTeamChat({ data: { key: officeKey, body } }), "That didn't send. Try again.");
          if (!result.ok) return result.error;
          setData(dataKey, () => result);
          return "";
        }}
      />
    </>
  );
}

/** The office's private folder: upload, open, comment, delete. */
export function Documents({ officeKey, name, home }: { officeKey: string; name: string; home: OfficeHome }) {
  const me = useMe();
  const docs = useData(me.id ? `offices:docs:${me.id}:${officeKey}` : null, () => deskDocs({ data: { key: officeKey } }), { what: "the documents" });
  const [busy, setBusy] = useState("");
  const [asking, setAsking] = useState("");
  const [said, setSaid] = useState(nothingSaid);
  const picker = useRef<HTMLInputElement | null>(null);

  async function upload(file: File) {
    setSaid(nothingSaid);
    setBusy(`Uploading ${file.name}… 0%`);
    const result = await act("offices:upload", async () => upAnswer(await uploadDirect("/api/office-doc", file, { key: officeKey }, (percent) => setBusy(`Uploading ${file.name}… ${percent}%`))), "That didn't upload. Check the connection and try again.");
    setBusy("");
    if (!result.ok) return setSaid({ text: result.error ?? "That didn't upload. Try again.", bad: true });
    setSaid({ text: `Uploaded: ${file.name}.`, bad: false });
    void refreshData(`offices:docs:`);
  }

  async function remove(part: string, label: string) {
    setAsking("");
    const result = await act("offices:doc-delete", () => deskDocDelete({ data: { key: officeKey, part } }), "That didn't delete. Try again.");
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    setSaid({ text: `Deleted: ${label}.`, bad: false });
    void refreshData(`offices:docs:`);
  }

  return (
    <>
      <OfficeHead title={`${name} · Documents`} back={home}>
        <p className="pp-lead">The office&apos;s private folder: only the team can see, open and comment. Files count towards your church&apos;s storage.</p>
      </OfficeHead>
      <Loaded state={docs} shapes={<CardShapes count={3} label="Opening the documents" />}>
        {(data) =>
          !data.ok ? (
            <EmptyNote title="The documents can't open">{data.error}</EmptyNote>
          ) : (
            <>
              {data.canUpload ? (
                <div className="tr-actions">
                  <input
                    ref={picker}
                    type="file"
                    hidden
                    accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.webp,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (file) void upload(file);
                    }}
                  />
                  <button type="button" className="ui-btn" disabled={Boolean(busy)} onClick={() => picker.current?.click()}>
                    Upload a document
                  </button>
                  <span className="pp-hint">PDF, Word or a picture, 25 MB at most.</span>
                </div>
              ) : null}
              {busy ? <p className="ui-said" role="status">{busy}</p> : null}
              <Said text={said.text} bad={said.bad} />
              {data.docs.length ? (
                <ul className="ui-card pp-list">
                  {data.docs.map((doc) => (
                    <li key={doc.part} className="pp-row of-doc">
                      <FileText size={22} className="of-doc-icon" aria-hidden="true" />
                      <span className="pp-row-words">
                        <a className="pp-row-name of-doc-name" href={doc.href} target="_blank" rel="noreferrer">
                          {doc.name}
                        </a>
                        <span className="pp-row-sub">{[doc.size ? sizeOf(doc.size) : "", doc.by, when(doc.at)].filter(Boolean).join(" · ")}</span>
                        {asking === doc.part ? (
                          <span className="of-confirm" role="alert">
                            Delete this document for the whole team? This can&apos;t be undone.
                            <span className="tr-actions">
                              <button type="button" className="ui-btn is-danger" onClick={() => void remove(doc.part, doc.name)}>
                                Yes, delete
                              </button>
                              <button type="button" className="ui-btn is-quiet" onClick={() => setAsking("")}>
                                Keep it
                              </button>
                            </span>
                          </span>
                        ) : (
                          <span className="tr-actions">
                            <Link to="/offices/$officeKey" params={{ officeKey }} search={{ ...home.search, v: "docs", doc: doc.part } as never} className="ui-btn is-quiet pp-small">
                              Comments{doc.comments ? ` (${doc.comments})` : ""}
                            </Link>
                            {data.canDeleteAll || (data.canUpload && doc.mine) ? (
                              <button type="button" className="ui-btn is-quiet pp-small" aria-label={`Delete ${doc.name}`} onClick={() => setAsking(doc.part)}>
                                Delete
                              </button>
                            ) : null}
                          </span>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyNote title="No documents yet">{data.canUpload ? "Upload the office's first document." : "The team's documents show here."}</EmptyNote>
              )}
            </>
          )
        }
      </Loaded>
    </>
  );
}

/** One document's comments, for the team. */
export function DocComments({ officeKey, part, back }: { officeKey: string; part: string; back: OfficeHome }) {
  useWritingPage();
  const me = useMe();
  const docs = useData(me.id ? `offices:docs:${me.id}:${officeKey}` : null, () => deskDocs({ data: { key: officeKey } }), { what: "the documents" });
  const dataKey = `offices:comments:${me.id}:${officeKey}:${part}`;
  const comments = useData(me.id ? dataKey : null, () => deskComments({ data: { key: officeKey, part, body: "" } }), { what: "the comments" });
  const doc = docs.data?.ok ? docs.data.docs.find((d) => d.part === part) : undefined;
  return (
    <>
      <OfficeHead title={doc?.name ?? "Comments"} back={back} />
      {doc ? (
        <a className="ui-btn is-quiet of-start" href={doc.href} target="_blank" rel="noreferrer">
          Open the document
        </a>
      ) : null}
      <Loaded state={comments} shapes={<CardShapes count={2} label="Opening the comments" />}>
        {(data) => (data.ok ? <Thread messages={data.comments} empty="No comments yet." /> : <EmptyNote title="The comments can't open">{data.error}</EmptyNote>)}
      </Loaded>
      <WriteBox
        label="Comment"
        placeholder="Comment for the team…"
        button="Comment"
        max={1000}
        send={async (body) => {
          const result = await act("offices:comment", () => deskComments({ data: { key: officeKey, part, body } }), "That didn't send. Try again.");
          if (!result.ok) return result.error;
          setData(dataKey, () => result);
          void refreshData(`offices:docs:`);
          return "";
        }}
      />
    </>
  );
}

/** The team: names and positions; the head (or a Lead admin) adds people and changes positions. */
export function TeamPeople({ page, home }: { page: OfficeData; home: OfficeHome }) {
  const me = useMe();
  const can = page.can.manageTeam;
  const people = useData(me.id && can ? `offices:people:${me.id}:${page.office.key}` : null, () => deskPeople({ data: { key: page.office.key } }), { what: "the church's members" });
  const [pick, setPick] = useState("");
  const [position, setPosition] = useState<Position>("member");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState(nothingSaid);

  async function set(userId: string, next: Position | "remove", name: string) {
    setBusy(true);
    setSaid(nothingSaid);
    const result = await act("offices:set-team", () => deskSetTeam({ data: next === "remove" ? { key: page.office.key, userId, remove: true } : { key: page.office.key, userId, position: next } }), "That didn't go through. Try again.");
    setBusy(false);
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    setPick("");
    setSaid({ text: next === "remove" ? `${name} is off the team.` : `${name} is ${page.positionNames[next]}.`, bad: false });
    void refreshData("offices:");
  }

  const onTeam = new Set(page.team.map((t) => t.userId));
  const choices = people.data?.ok ? people.data.people.filter((p) => !onTeam.has(p.userId)) : [];
  return (
    <>
      <OfficeHead title={`${page.office.name} · Team`} back={home} />
      {page.team.length ? (
        <ul className="ui-card pp-list">
          {page.team.map((t) => (
            <li key={t.userId} className="pp-row of-member">
              <Face name={t.name} imageUrl={t.image} id={t.userId} size={40} />
              <span className="pp-row-words">
                <span className="pp-row-name">{t.name}</span>
                <span className="pp-row-sub">{t.positionName}</span>
              </span>
              {can ? (
                <span className="tr-actions">
                  <select className="ui-field of-select" aria-label={`${t.name}'s position`} value={t.position} disabled={busy} onChange={(e) => void set(t.userId, e.target.value as Position, t.name)}>
                    {POSITIONS.map((p) => (
                      <option key={p} value={p}>
                        {page.positionNames[p]}
                      </option>
                    ))}
                  </select>
                  <button type="button" className="ui-btn is-quiet pp-small" disabled={busy} onClick={() => void set(t.userId, "remove", t.name)}>
                    Remove
                  </button>
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyNote title="No one on the team yet">{can ? "Add the first person below." : "The office's head adds the team."}</EmptyNote>
      )}
      <Said text={said.text} bad={said.bad} />
      {can ? (
        <div className="ui-card pp-card pp-form">
          <p className="pp-row-name">Add someone</p>
          <label className="pp-field">
            <span className="ui-label">Church member</span>
            <select className="ui-field" value={pick} onChange={(e) => setPick(e.target.value)}>
              <option value="">{people.data ? "Choose a person…" : "Opening the members…"}</option>
              {choices.map((p) => (
                <option key={p.userId} value={p.userId}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label className="pp-field">
            <span className="ui-label">Position</span>
            <select className="ui-field" value={position} onChange={(e) => setPosition(e.target.value as Position)}>
              {POSITIONS.map((p) => (
                <option key={p} value={p}>
                  {page.positionNames[p]}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="ui-btn" disabled={!pick || busy} onClick={() => void set(pick, position, choices.find((p) => p.userId === pick)?.name ?? "They")}>
            Add to the team
          </button>
        </div>
      ) : null}
      <div className="ui-card pp-card">
        {POSITIONS.map((p) => (
          <p key={p} className="pp-words">
            <b>{page.positionNames[p]}</b>: <span className="pp-quiet">{POSITION_DOES[p]}</span>
          </p>
        ))}
      </div>
    </>
  );
}

/** The head's settings: what it offers, its line, the weekly programme, position names. */
export function OfficeSettings({ page, home }: { page: OfficeData; home: OfficeHome }) {
  useWritingPage();
  const navigate = useNavigate();
  const [names, setNames] = useState<Record<Position, string>>({ ...page.positionNames });
  const [programme, setProgramme] = useState(page.programme);
  const [actions, setActions] = useState<string[]>(page.office.actions);
  const [description, setDescription] = useState(page.office.description);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState(nothingSaid);
  async function save() {
    setBusy(true);
    setSaid(nothingSaid);
    const positionNames = Object.fromEntries(POSITIONS.map((p) => [p, names[p] === POSITION_NAMES[p] ? "" : names[p]]));
    const result = await act("offices:settings", () => deskSettings({ data: { key: page.office.key, positionNames, programme, actions, description } }), "That didn't save. Try again.");
    setBusy(false);
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    void refreshData("offices:");
    void navigate({ to: home.to as never, params: home.params as never, search: home.search as never });
  }
  return (
    <>
      <OfficeHead title={`${page.office.name} · Settings`} back={home} />
      <div className="ui-card pp-card pp-form">
        <label className="pp-field">
          <span className="ui-label">One-line description</span>
          <input className="ui-field" maxLength={120} value={description} onChange={(e) => setDescription(e.target.value)} />
        </label>
        <ActionsPicker value={actions} onChange={setActions} />
        {actions.includes("calendar") ? (
          <label className="pp-field">
            <span className="ui-label">Weekly programme (members read it)</span>
            <textarea className="ui-field of-area is-tall" maxLength={3000} value={programme} onChange={(e) => setProgramme(e.target.value)} placeholder={"Monday: closed\nTuesday: 12 pm onwards\nSunday: after the service"} />
          </label>
        ) : null}
        <fieldset className="of-fieldset">
          <legend className="ui-label">Position names in this office</legend>
          {POSITIONS.map((p) => (
            <label key={p} className="pp-field">
              <span className="pp-hint">{POSITION_NAMES[p]}</span>
              <input className="ui-field" maxLength={30} value={names[p]} onChange={(e) => setNames((n) => ({ ...n, [p]: e.target.value }))} />
            </label>
          ))}
        </fieldset>
        <Said text={said.text} bad={said.bad} />
        <span className="tr-actions">
          <button type="button" className="ui-btn" disabled={busy} onClick={() => void save()}>
            {busy ? "Saving…" : "Save settings"}
          </button>
          <Link to={home.to as never} params={home.params as never} search={home.search as never} className="ui-btn is-quiet">
            Cancel
          </Link>
        </span>
      </div>
    </>
  );
}

/** What members can do at an office: one switch row each. */
export function ActionsPicker({ value, onChange }: { value: string[]; onChange: (next: string[]) => void }) {
  return (
    <fieldset className="of-fieldset">
      <legend className="ui-label">What members can do</legend>
      {DESK_ACTIONS.map((a) => {
        const on = value.includes(a.key);
        return (
          <span key={a.key} className="pp-switch-row of-action">
            <span className="pp-menu-words">
              <span className="pp-setting-name">{a.name}</span>
              <span className="pp-menu-hint">{a.hint}</span>
            </span>
            <button type="button" role="switch" aria-checked={on} aria-label={a.name} className="pp-switch" onClick={() => onChange(on ? value.filter((x) => x !== a.key) : [...value, a.key])} />
          </span>
        );
      })}
    </fieldset>
  );
}
