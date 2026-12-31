// 31 Dec 2026 (JT): one person in Connections (/connections/@username). Before connecting: their
// username and church, with Connect (and a short note), Request sent (Cancel), or Accept / Decline /
// Block. Once connected: the conversation, calls once you've both written, and Block, Report and Remove
// connection. Block and Report are on every card, whatever the state.
import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { ChevronLeft, Flag, MoreVertical, Ban, UserMinus } from "lucide-react";
import {
  answerRequest,
  blockPerson,
  cancelRequest,
  removeConnection,
  reportPerson,
  sendConnectMessage,
  sendRequest,
  unblockPerson,
  type PersonCard,
} from "@/lib/porch/connections";
import { MESSAGE_MAX, NOTE_MAX, REPORT_REASONS, type ReportReason } from "@/lib/porch/connect-words";
import { CallButton } from "@/screens/calls/call-button";
import { act } from "@/ui/act";
import { EmptyNote, Face, LinkedText, Loaded, Said } from "@/ui/parts";
import { Sheet } from "@/ui/sheet";
import { useMe } from "@/screens/porch/porch-data";
import { Compose, Convo, Messages } from "@/screens/chat/convo-parts";
import { clock, dayLabel } from "@/screens/chat/when";
import { freshenConnections, usePerson } from "./connect-data";

type Found = Extract<PersonCard, { found: true }>;

function BackToConnections() {
  return (
    <Link to="/connections" className="ui-iconbtn ch-back" aria-label="Back to Connections">
      <ChevronLeft size={22} aria-hidden="true" />
    </Link>
  );
}

export function ConnectPerson({ username }: { username: string }) {
  const me = useMe();
  const clean = username.replace(/^@/, "");
  const card = usePerson(me.id, clean);
  return (
    <Loaded
      state={card}
      shapes={
        <div className="pf-page cx-page" role="status" aria-label="Opening this person">
          <span className="ui-shape" style={{ width: "50%", height: 18 }} />
        </div>
      }
    >
      {(data) => {
        if (!data.found) {
          return (
            <div className="pf-page cx-page">
              <EmptyNote
                title={
                  data.whyCode === "no-church"
                    ? "Join a church to connect with others"
                    : data.whyCode === "no-username"
                      ? "Pick a username first"
                      : data.whyCode === "no-age"
                        ? "Say your date of birth first"
                        : data.whyCode
                          ? "Connections aren't open to you"
                          : "Not here"
                }
                action={
                  data.whyCode === "no-church" ? (
                    <Link to="/find" className="ui-btn">
                      Find porches
                    </Link>
                  ) : data.whyCode === "no-username" ? (
                    <Link to="/my-details" className="ui-btn">
                      Pick a username
                    </Link>
                  ) : (
                    <Link to="/connections" className="ui-btn">
                      {data.whyCode === "no-age" ? "Open Connections" : "Back to Connections"}
                    </Link>
                  )
                }
              >
                {data.why}
              </EmptyNote>
            </div>
          );
        }
        if (data.relation === "connected" && data.available) return <Conversation card={data} />;
        return <Card card={data} />;
      }}
    </Loaded>
  );
}

/** Block, Report and (once connected) Remove connection. */
function MoreSheet({ card, open, onClose, onSaid }: { card: Found; open: boolean; onClose: () => void; onSaid: (text: string, bad: boolean) => void }) {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"" | "report" | "block" | "remove">("");
  const [reason, setReason] = useState<ReportReason | "">("");
  const [note, setNote] = useState("");
  const [alsoBlock, setAlsoBlock] = useState(true);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const close = () => {
    setMode("");
    setSaid("");
    onClose();
  };
  async function run(where: string, work: () => Promise<{ ok: boolean; error?: string }>, done: string, leave: boolean) {
    setBusy(true);
    setSaid("");
    const result = await act(where, work, "That didn't go through. Try again.");
    setBusy(false);
    if (!result.ok) return setSaid(result.error ?? "That didn't go through. Try again.");
    close();
    onSaid(done, false);
    freshenConnections();
    if (leave) void navigate({ to: "/connections" });
  }
  return (
    <Sheet open={open} onClose={close} title={card.name} tag="connect:more">
      {mode === "" ? (
        <div className="ch-actions">
          <button type="button" onClick={() => setMode("report")}>
            <Flag size={20} aria-hidden="true" /> Report
          </button>
          {card.relation === "blocked" ? null : (
            <button type="button" onClick={() => setMode("block")}>
              <Ban size={20} aria-hidden="true" /> Block
            </button>
          )}
          {card.relation === "connected" ? (
            <button type="button" onClick={() => setMode("remove")}>
              <UserMinus size={20} aria-hidden="true" /> Remove connection
            </button>
          ) : null}
        </div>
      ) : mode === "report" ? (
        <div className="cx-sheet">
          <p className="pp-hint">Reports go to Porchbook&apos;s owners only. {card.name} isn&apos;t told who reported them.</p>
          <div className="cx-reasons" role="group" aria-label="Reason">
            {(Object.keys(REPORT_REASONS) as ReportReason[]).map((key) => (
              <button key={key} type="button" className={`ui-chip${reason === key ? " is-on" : ""}`} aria-pressed={reason === key} onClick={() => setReason(key)}>
                {REPORT_REASONS[key]}
              </button>
            ))}
          </div>
          <label className="cx-field">
            <span>Anything to add (optional)</span>
            <textarea value={note} maxLength={500} rows={3} onChange={(event) => setNote(event.target.value)} />
          </label>
          <label className="cx-check">
            <input type="checkbox" checked={alsoBlock} onChange={(event) => setAlsoBlock(event.target.checked)} /> Also block {card.name}
          </label>
          <button
            type="button"
            className="ui-btn"
            disabled={busy || !reason}
            onClick={() => void run("connect:report", () => reportPerson({ data: { username: card.username, reason, note, block: alsoBlock } }), "Reported. Thank you.", alsoBlock)}
          >
            {busy ? "Sending…" : "Send report"}
          </button>
          <Said text={said} bad />
        </div>
      ) : mode === "block" ? (
        <div className="cx-sheet">
          <p>Block {card.name}? Your connection and conversation end, and they can&apos;t find you, message you, call you or send you requests. They aren&apos;t told.</p>
          <button type="button" className="ui-btn is-danger" disabled={busy} onClick={() => void run("connect:block", () => blockPerson({ data: { username: card.username } }), "Blocked", true)}>
            Block
          </button>
          <button type="button" className="ui-btn is-quiet" onClick={() => setMode("")}>
            Not now
          </button>
          <Said text={said} bad />
        </div>
      ) : (
        <div className="cx-sheet">
          <p>Remove {card.name} from your connections? The conversation goes too. They aren&apos;t told.</p>
          <button type="button" className="ui-btn is-danger" disabled={busy} onClick={() => void run("connect:remove", () => removeConnection({ data: { username: card.username } }), "Connection removed", true)}>
            Remove connection
          </button>
          <button type="button" className="ui-btn is-quiet" onClick={() => setMode("")}>
            Not now
          </button>
          <Said text={said} bad />
        </div>
      )}
    </Sheet>
  );
}

/** Not (yet) a connection: who they are and what can be done. */
function Card({ card }: { card: Found }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState({ text: "", bad: false });
  const [more, setMore] = useState(false);
  async function run(where: string, work: () => Promise<{ ok: boolean; error?: string }>, done: string) {
    setBusy(true);
    setSaid({ text: "", bad: false });
    const result = await act(where, work, "That didn't go through. Try again.");
    setBusy(false);
    setSaid(result.ok ? { text: done, bad: false } : { text: result.error ?? "That didn't go through. Try again.", bad: true });
    freshenConnections();
  }
  return (
    <div className="pf-page cx-page">
      <div className="cx-top">
        <BackToConnections />
        <button type="button" className="ui-iconbtn" aria-label="More" onClick={() => setMore(true)}>
          <MoreVertical size={20} aria-hidden="true" />
        </button>
      </div>
      <div className="ui-card cx-card cx-person">
        <Face name={card.name.replace(/^@/, "")} id={`cx-${card.username}`} size={64} />
        <h1 className="cx-name">{card.name}</h1>
        {card.name !== `@${card.username}` ? <p className="pp-hint">@{card.username}</p> : null}
        {card.church ? <p className="cx-church">{card.church}</p> : null}

        {card.sameChurch ? (
          <p className="pp-hint">You&apos;re in the same church: message them in Chat.</p>
        ) : card.relation === "blocked" ? (
          <>
            <p className="pp-hint">You&apos;ve blocked this person.</p>
            <button type="button" className="ui-btn is-quiet" disabled={busy} onClick={() => void run("connect:unblock", () => unblockPerson({ data: { username: card.username } }), "Unblocked")}>
              Unblock
            </button>
          </>
        ) : card.relation === "connected" ? (
          <p className="pp-hint">Unavailable for now</p>
        ) : card.relation === "sent" ? (
          <>
            <p className="pp-hint">Request sent</p>
            <button type="button" className="ui-btn is-quiet" disabled={busy} onClick={() => void run("connect:cancel", () => cancelRequest({ data: { username: card.username } }), "Request cancelled")}>
              Cancel request
            </button>
          </>
        ) : card.relation === "asked" ? (
          <>
            <p className="pp-hint">{card.name} would like to connect with you.</p>
            {card.note ? <p className="cx-note">&ldquo;{card.note}&rdquo;</p> : null}
            <div className="cx-buttons">
              <button type="button" className="ui-btn" disabled={busy} onClick={() => void run("connect:answer", () => answerRequest({ data: { username: card.username, answer: "accept" } }), "Connected")}>
                Accept
              </button>
              <button type="button" className="ui-btn is-quiet" disabled={busy} onClick={() => void run("connect:answer", () => answerRequest({ data: { username: card.username, answer: "decline" } }), "Declined")}>
                Decline
              </button>
              <button type="button" className="ui-btn is-quiet is-danger" disabled={busy} onClick={() => void run("connect:answer", () => answerRequest({ data: { username: card.username, answer: "block" } }), "Blocked")}>
                Block
              </button>
            </div>
          </>
        ) : card.takes ? (
          <p className="pp-hint">{card.takes}</p>
        ) : (
          <form
            className="cx-connect"
            onSubmit={(event) => {
              event.preventDefault();
              void run("connect:request", () => sendRequest({ data: { username: card.username, note } }), "Request sent");
            }}
          >
            <label className="cx-field">
              <span>A short note (optional)</span>
              <textarea value={note} maxLength={NOTE_MAX} rows={2} onChange={(event) => setNote(event.target.value)} placeholder="Say who you are and why you'd like to connect" />
              <small className="cx-count">
                {note.length} of {NOTE_MAX}
              </small>
            </label>
            <button type="submit" className="ui-btn" disabled={busy}>
              {busy ? "Sending…" : "Connect"}
            </button>
          </form>
        )}
        <Said text={said.text} bad={said.bad} />
        <p className="pp-hint cx-small">They see only your username and church (and your full name if you share it). Never your church&apos;s posts, offices or members.</p>
      </div>
      <MoreSheet card={card} open={more} onClose={() => setMore(false)} onSaid={(text, bad) => setSaid({ text, bad })} />
    </div>
  );
}

/** Connected: the conversation. Words only (no photos), calls once you've both written. */
function Conversation({ card }: { card: Found }) {
  const [draft, setDraft] = useState("");
  const [said, setSaid] = useState({ text: "", bad: false });
  const [sending, setSending] = useState(false);
  const [follow, setFollow] = useState(0);
  const [more, setMore] = useState(false);
  // The Chat tab's count catches up when the newest message changes.
  const newest = card.messages.at(-1)?.id ?? 0;
  useEffect(() => {
    if (newest) freshenConnectionsQuietly();
  }, [newest]);
  async function send() {
    const body = draft.trim();
    if (!body) return;
    setSending(true);
    setSaid({ text: "", bad: false });
    const result = await act("connect:send", () => sendConnectMessage({ data: { username: card.username, body } }), "Your message didn't go. Try again.");
    setSending(false);
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    setDraft("");
    setFollow((n) => n + 1);
    freshenConnections();
  }
  const head = (
    <>
      <BackToConnections />
      <span className="ch-who">
        <span className="ch-face">
          <Face name={card.name.replace(/^@/, "")} id={`cx-${card.username}`} size={40} />
        </span>
        <span className="ch-who-words">
          <span className="ch-who-name">{card.name}</span>
          <span className="ch-who-line">{card.church ? `${card.church} · Connection` : "Connection"}</span>
        </span>
      </span>
      {card.canCall ? <CallButton userId={card.userId} name={card.name} /> : null}
      {card.canVideo ? <CallButton video userId={card.userId} name={card.name} /> : null}
      <button type="button" className="ui-iconbtn" aria-label="More" onClick={() => setMore(true)}>
        <MoreVertical size={20} aria-hidden="true" />
      </button>
    </>
  );
  let lastDay = "";
  return (
    <>
      <Convo
        label={`Conversation with ${card.name}`}
        head={head}
        compose={
          <div className="ch-bottom">
            <Said text={said.text} bad={said.bad} />
            <Compose id="cx-compose" value={draft} onChange={setDraft} onSend={() => void send()} placeholder="Message" maxLength={MESSAGE_MAX} canSend={!sending && draft.trim().length > 0} />
          </div>
        }
      >
        <Messages newest={String(newest)} follow={follow}>
          {card.callWhy ? <p className="ch-hello cx-callwhy">{card.callWhy}</p> : null}
          {card.messages.length === 0 ? (
            <p className="ch-hello">You&apos;re connected. Say hello. Keep personal details to yourself until you know someone well.</p>
          ) : (
            card.messages.map((message) => {
              const day = dayLabel(message.at);
              const showDay = day !== lastDay;
              lastDay = day;
              return (
                <div key={message.id} className={`ch-line${message.mine ? " is-mine" : ""}`}>
                  {showDay ? <p className="ch-day">{day}</p> : null}
                  <div className={`ch-bubble${message.mine ? " is-mine" : ""}`}>
                    <LinkedText text={message.body} />
                    <span className="ch-meta">
                      <time dateTime={message.at}>{clock(message.at)}</time>
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </Messages>
      </Convo>
      <MoreSheet card={card} open={more} onClose={() => setMore(false)} onSaid={(text, bad) => setSaid({ text, bad })} />
    </>
  );
}

function freshenConnectionsQuietly() {
  // Only the lists (this conversation is already fresh).
  freshenConnections();
}
