// R3 (17 Dec 2026): a group's conversation, and Group info.
// - Header: Back, the group's face and name (tap for Group info), how many members.
// - Bubbles with the writer's name, times and day labels; the typing box rides above the keyboard.
// - Group info: what it's for, who leads it, its members; the leader adds and removes people and keeps
//   its accountability; a member can leave.
// Everything loads through chat-data.ts (live on the shared clock); every action goes through `act`.

import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Users } from "lucide-react";
import { addGroupAccount, addGroupNote, addToGroup, removeFromGroup, removeGroupAccount, type GroupNote, type GroupPage } from "@/lib/porch/groups";
import { W } from "@/components/porch/words";
import { act } from "@/ui/act";
import { CardShapes, Face, LinkedText, Loaded, Said } from "@/ui/parts";
import { Sheet } from "@/ui/sheet";
import { useMe } from "@/screens/porch/porch-data";
import { freshenGroup, useGroup, useGroupAccounts, useGroupInfo, usePeople } from "./chat-data";
import { BackToChat, Compose, Convo, Messages } from "./convo-parts";
import { clock, dayLabel } from "./when";

type Sending = { tempId: number; note: GroupNote; sentAt: number };

const arrived = (page: GroupPage, item: Sending) => page.notes.some((note) => note.authorId === item.note.authorId && note.body === item.note.body && Date.parse(note.createdAt) >= item.sentAt - 120_000);

export function GroupScreen({ groupId }: { groupId: string }) {
  const me = useMe();
  const id = Number(groupId);
  const group = useGroup(me.id, Number.isInteger(id) ? id : 0, me.seed);
  return (
    <Loaded
      state={group}
      shapes={
        <Convo label="Group" head={<BackToChat />} compose={null}>
          <div className="ch-messages" role="status" aria-label="Opening the group">
            <span className="ui-shape ch-shape-bubble" />
            <span className="ui-shape ch-shape-bubble is-mine" />
          </div>
        </Convo>
      }
    >
      {(page) =>
        page ? (
          <GroupConversation page={page} />
        ) : (
          <div className="ch-note-card">
            <h1>That group isn't yours</h1>
            <p>Only people the leader added can open it.</p>
            <Link to="/messages" className="ui-btn">
              Back to Chat
            </Link>
          </div>
        )
      }
    </Loaded>
  );
}

function GroupConversation({ page }: { page: GroupPage }) {
  const me = useMe();
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState<Sending[]>([]);
  const [said, setSaid] = useState("");
  const [follow, setFollow] = useState(0);
  const [info, setInfo] = useState(false);

  useEffect(() => {
    setSending((list) => (list.some((item) => arrived(page, item)) ? list.filter((item) => !arrived(page, item)) : list));
  }, [page]);

  async function send() {
    const body = draft.trim();
    if (!body) return;
    const tempId = -Date.now();
    const item: Sending = { tempId, sentAt: Date.now(), note: { id: tempId, authorId: me.id, authorName: me.seed.displayName, authorImage: null, body, createdAt: new Date().toISOString() } };
    setSending((list) => [...list, item]);
    setDraft("");
    setSaid("");
    setFollow((n) => n + 1);
    const result = await act("chat:group-send", () => addGroupNote({ data: { groupId: page.id, body, ...me.seed } }), "Couldn't send that. Check your connection and try again.");
    if (!result.ok) {
      setSending((list) => list.filter((one) => one.tempId !== tempId));
      setDraft(body);
      setSaid(result.error);
      return;
    }
    freshenGroup(me.id, page.id);
  }

  const count = page.members.length;
  const notes = [...page.notes, ...sending.map((item) => item.note)];
  let lastDay = "";

  return (
    <Convo
      label={`${page.name} (group)`}
      head={
        <>
          <BackToChat />
          <button type="button" className="ch-who" onClick={() => setInfo(true)}>
            <Face name={page.name} id={`group-${page.id}`} size={40} />
            <span className="ch-who-words">
              <span className="ch-who-name">{page.name}</span>
              <span className="ch-who-line">
                {count} {count === 1 ? "member" : "members"} · tap for group info
              </span>
            </span>
          </button>
          <button type="button" className="ui-iconbtn" aria-label="Group info" onClick={() => setInfo(true)}>
            <Users size={20} aria-hidden="true" />
          </button>
        </>
      }
      compose={
        <div className="ch-bottom">
          <Said text={said} bad />
          <Compose id="group-note" value={draft} onChange={setDraft} onSend={() => void send()} placeholder={`Message ${page.name}…`} maxLength={800} canSend={Boolean(draft.trim())} />
        </div>
      }
    >
      <Messages newest={String(notes.at(-1)?.id ?? "")} follow={follow}>
        {notes.length === 0 ? (
          <p className="ch-hello">No messages yet. Say hello to the group.</p>
        ) : (
          notes.map((note) => {
            const day = dayLabel(note.createdAt);
            const showDay = day !== lastDay;
            lastDay = day;
            const mine = note.authorId === me.id;
            return (
              <div key={note.id} className={`ch-line${mine ? " is-mine" : ""}`}>
                {showDay ? <p className="ch-day">{day}</p> : null}
                <div className={`ch-bubble${mine ? " is-mine" : ""}`}>
                  {mine ? null : <p className="ch-author">{note.authorName}</p>}
                  <LinkedText text={note.body} />
                  <span className="ch-meta">
                    <time dateTime={note.createdAt}>{note.id < 0 ? "Sending…" : clock(note.createdAt)}</time>
                  </span>
                </div>
              </div>
            );
          })
        )}
      </Messages>
      <GroupInfo groupId={page.id} name={page.name} open={info} onClose={() => setInfo(false)} />
    </Convo>
  );
}

function GroupInfo({ groupId, name, open, onClose }: { groupId: number; name: string; open: boolean; onClose: () => void }) {
  const me = useMe();
  const navigate = useNavigate();
  const info = useGroupInfo(me.id, groupId, me.seed, open);
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState("");
  const [sureRemove, setSureRemove] = useState("");
  const [sureLeave, setSureLeave] = useState(false);
  const [said, setSaid] = useState({ text: "", bad: false });
  const people = usePeople(me.id, me.seed, open && adding);

  async function change(where: string, task: () => Promise<{ ok: boolean; error?: string }>, fallback: string) {
    setSaid({ text: "", bad: false });
    const result = await act(where, async () => {
      const answer = await task();
      return answer.ok ? { ok: true as const } : { ok: false as const, error: answer.error ?? fallback };
    }, fallback);
    if (!result.ok) setSaid({ text: result.error, bad: true });
    freshenGroup(me.id, groupId);
    return result.ok;
  }

  return (
    <Sheet open={open} onClose={onClose} title="Group info" tag="group:info">
      <Loaded state={info} shapes={<CardShapes count={2} label="Opening the group" />}>
        {(result) => {
          if (!result.ok) return <Said text={result.error} bad />;
          const { group, members, canManage, isMember } = result;
          const isLeader = group.ownerId === me.id;
          const inGroup = new Set(members.map((member) => member.userId));
          const needle = query.trim().toLowerCase();
          const candidates = (people.data ?? []).filter((person) => !inGroup.has(person.userId) && needle && person.displayName.toLowerCase().includes(needle)).slice(0, 12);
          return (
            <div className="ch-info">
              <div className="ch-info-top">
                <Face name={name} id={`group-${groupId}`} size={84} />
                <h3>{group.name}</h3>
                {group.purpose ? <p>{group.purpose}</p> : null}
                <p className="ch-info-led">Led by {group.ownerName}</p>
              </div>

              {canManage ? (
                <div className="ch-info-block">
                  <button type="button" className="ui-btn" onClick={() => setAdding((on) => !on)}>
                    {adding ? "Done adding" : "Add people"}
                  </button>
                  {adding ? (
                    <>
                      <label className="ch-field">
                        <span>Who would you like to add?</span>
                        <input className="ui-field" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Type a name" />
                      </label>
                      {people.status === "problem" ? <Said text={people.problem ?? "Couldn't load the people in your church."} bad /> : null}
                      <ul className="ch-people">
                        {candidates.map((person) => (
                          <li key={person.userId}>
                            <Face name={person.displayName} imageUrl={person.imageUrl} id={person.userId} size={36} />
                            <span>{person.displayName}</span>
                            <button
                              type="button"
                              className="ui-btn is-quiet"
                              onClick={() => void change("chat:group-add", () => addToGroup({ data: { groupId, userId: person.userId } }), "Couldn't add them. Try again.").then((ok) => ok && setQuery(""))}
                            >
                              Add
                            </button>
                          </li>
                        ))}
                      </ul>
                    </>
                  ) : null}
                </div>
              ) : null}

              <h4 className="ch-section">Members · {members.length}</h4>
              <ul className="ch-people">
                {members.map((member) => (
                  <li key={member.userId}>
                    <Face name={member.displayName} imageUrl={member.imageUrl} id={member.userId} size={36} />
                    <span>
                      {member.displayName}
                      {member.leader ? <b className="ch-tag is-green">Leader</b> : null}
                    </span>
                    {canManage && !member.leader ? (
                      sureRemove === member.userId ? (
                        <span className="ch-sure">
                          <button type="button" className="ui-btn is-danger" onClick={() => void change("chat:group-remove", () => removeFromGroup({ data: { groupId, userId: member.userId } }), "Couldn't remove them. Try again.").then(() => setSureRemove(""))}>
                            Remove
                          </button>
                          <button type="button" className="ui-btn is-quiet" onClick={() => setSureRemove("")}>
                            Keep
                          </button>
                        </span>
                      ) : (
                        <button type="button" className="ui-btn is-quiet" aria-label={`Remove ${member.displayName}`} onClick={() => setSureRemove(member.userId)}>
                          Remove
                        </button>
                      )
                    ) : null}
                  </li>
                ))}
              </ul>

              {canManage ? <Accountability groupId={groupId} /> : null}

              {isMember && !isLeader ? (
                <div className="ch-info-block">
                  {sureLeave ? (
                    <div className="ch-sure">
                      <span>Leave this group?</span>
                      <button
                        type="button"
                        className="ui-btn is-danger"
                        onClick={() =>
                          void change("chat:group-leave", () => removeFromGroup({ data: { groupId, userId: me.id } }), "Couldn't leave just now. Try again.").then((ok) => {
                            if (ok) void navigate({ to: "/messages" });
                          })
                        }
                      >
                        Leave
                      </button>
                      <button type="button" className="ui-btn is-quiet" onClick={() => setSureLeave(false)}>
                        Stay
                      </button>
                    </div>
                  ) : (
                    <button type="button" className="ui-btn is-quiet" onClick={() => setSureLeave(true)}>
                      <W k="groups.leave">Leave this group</W>
                    </button>
                  )}
                </div>
              ) : null}
              <Said text={said.text} bad={said.bad} />
            </div>
          );
        }}
      </Loaded>
    </Sheet>
  );
}

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const niceDay = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });

/** The leader accounts for what happens in the group. Only the leader and the developer see it. */
function Accountability({ groupId }: { groupId: number }) {
  const me = useMe();
  const accounts = useGroupAccounts(me.id, groupId, true);
  const [writing, setWriting] = useState(false);
  const [day, setDay] = useState(today);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const [open, setOpen] = useState(0);
  const [sureGone, setSureGone] = useState(0);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!body.trim()) return setSaid("Write the activity.");
    setBusy(true);
    setSaid("");
    const result = await act("chat:group-account", () => addGroupAccount({ data: { groupId, happenedOn: day, attended: null, body, needs: "" } }), "That didn't save. Try again.");
    setBusy(false);
    if (!result.ok) return setSaid(result.error);
    setBody("");
    setDay(today());
    setWriting(false);
    freshenGroup(me.id, groupId);
  }

  async function remove(id: number) {
    const result = await act("chat:group-account-remove", () => removeGroupAccount({ data: { groupId, id } }), "Couldn't remove it.");
    setSureGone(0);
    if (!result.ok) setSaid(result.error);
    freshenGroup(me.id, groupId);
  }

  return (
    <section className="ch-info-block" aria-label="Accountability">
      <h4 className="ch-section">Accountability{accounts.data?.ok ? ` · ${accounts.data.accounts.length}` : ""}</h4>
      <p className="ch-small">Only you and the developer see this. Account for what happens in your group.</p>
      {writing ? (
        <form className="ch-account-form" onSubmit={(event) => void save(event)}>
          <label className="ch-field">
            <span>Day</span>
            <input className="ui-field" type="date" value={day} max={today()} onChange={(event) => setDay(event.target.value)} />
          </label>
          <label className="ch-field">
            <span>Activity</span>
            <textarea
              className="ui-field ch-account-box"
              value={body}
              rows={10}
              maxLength={20000}
              onChange={(event) => {
                setBody(event.target.value);
                // Grows with what's written, so there's always room to keep typing.
                event.target.style.height = "auto";
                event.target.style.height = `${Math.max(event.target.scrollHeight, 240)}px`;
              }}
            />
          </label>
          <div className="ch-sure">
            <button type="submit" className="ui-btn" disabled={busy}>
              {busy ? "Saving…" : "Save account"}
            </button>
            <button type="button" className="ui-btn is-quiet" onClick={() => setWriting(false)}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <button type="button" className="ui-btn" onClick={() => setWriting(true)}>
          New account
        </button>
      )}
      <Loaded state={accounts} shapes={<CardShapes count={1} label="Opening the accountability" />}>
        {(result) =>
          !result.ok ? (
            <Said text={result.error} bad />
          ) : result.accounts.length ? (
            <ul className="ch-accounts">
              {result.accounts.map((a) => (
                <li key={a.id}>
                  <button type="button" className="ch-account-head" aria-expanded={open === a.id} onClick={() => setOpen((now) => (now === a.id ? 0 : a.id))}>
                    <b>{niceDay(a.happenedOn)}</b>
                    <span>{a.attended !== null ? `${a.attended} attended` : ""}</span>
                  </button>
                  <p className={`ch-account-body${open === a.id ? "" : " is-short"}`}>{a.body}</p>
                  {open === a.id ? (
                    <>
                      {a.needs ? (
                        <p className="ch-account-body">
                          <b>Needs · </b>
                          {a.needs}
                        </p>
                      ) : null}
                      <div className="ch-sure">
                        <span className="ch-small">By {a.authorName || "the leader"}</span>
                        {a.authorId === me.id || result.founder ? (
                          sureGone === a.id ? (
                            <>
                              <button type="button" className="ui-btn is-danger" onClick={() => void remove(a.id)}>
                                Remove
                              </button>
                              <button type="button" className="ui-btn is-quiet" onClick={() => setSureGone(0)}>
                                Keep
                              </button>
                            </>
                          ) : (
                            <button type="button" className="ui-btn is-quiet" onClick={() => setSureGone(a.id)}>
                              Remove
                            </button>
                          )
                        ) : null}
                      </div>
                    </>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="ch-small">No accounts yet.</p>
          )
        }
      </Loaded>
      <Said text={said} bad />
    </section>
  );
}
