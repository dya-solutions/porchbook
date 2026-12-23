// R8 (22 Dec 2026): "Continue as", written fresh (REBUILD-PLAN.md). Replaces act-as.
//
// N3 (decision 43): one login for everyone. Someone who runs a ministry (or is a church's admin) switches
// between "Me" and that porch by tapping their picture: "Continue as me / Continue as [ministry]". While
// acting as it, the whole app becomes that porch's own screen, with a clear "Acting as" bar, and their
// church's private porch is closed until they're "me" again. Who may act as what is decided on the server.

import { useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { actAs, ministryHome, ministryTeamMessages, sendMinistryTeamMessage } from "@/lib/porch/porch-join";
import { formatWhen } from "@/lib/porch/model";
import { useData } from "@/lib/data/use-data";
import { refreshData } from "@/lib/data/store";
import { ManageScreen } from "@/screens/manage/manage";
import { PorchPage } from "@/screens/porch/public";
import { Bell } from "@/screens/porch/bell";
import type { Account } from "@/screens/sign-in/account";
import { Sheet } from "@/ui/sheet";
import { Face, Said, initials } from "@/ui/parts";
import { act } from "@/ui/act";

type Me = { id: string; name: string; imageUrl: string | null };

async function switchTo(porchId: number) {
  const result = await act("sign-in:act-as", () => actAs({ data: { porchId } }), "That didn't work. Try again.");
  if (result.ok) window.location.replace("/?room=all");
  return result;
}

/** The "Continue as" panel. */
export function ActAsSheet({ account, me, churchName, onClose }: { account: Account; me: Me; churchName: string; onClose: () => void }) {
  const [busy, setBusy] = useState(0);
  const [error, setError] = useState("");
  const actingId = account.acting?.id ?? 0;
  const go = async (porchId: number) => {
    if (porchId === actingId) return onClose();
    setBusy(porchId || -1);
    setError("");
    const result = await switchTo(porchId);
    if (!result.ok) {
      setBusy(0);
      setError(result.error);
    }
  };
  return (
    <Sheet open onClose={onClose} title="Continue as" tag="sign-in:act-as">
      <div className="si-as-list">
        <button type="button" className={`si-as${!actingId ? " is-on" : ""}`} disabled={busy !== 0} aria-pressed={!actingId} onClick={() => void go(0)}>
          <Face name={me.name} imageUrl={me.imageUrl} id={me.id} size={44} />
          <span className="si-as-words">
            <b>Me{account.username ? ` (@${account.username})` : ""}</b>
            <span>{churchName ? `Your church: ${churchName}` : "Not in a church yet"}</span>
          </span>
          {!actingId ? <span className="si-now">Now</span> : null}
        </button>
        {account.ministries.map((ministry) => (
          <button
            key={ministry.id}
            type="button"
            className={`si-as${actingId === ministry.id ? " is-on" : ""}`}
            disabled={busy !== 0}
            aria-pressed={actingId === ministry.id}
            onClick={() => void go(ministry.id)}
          >
            <span className="si-badge" aria-hidden="true">
              {initials(ministry.name)}
            </span>
            <span className="si-as-words">
              <b>{ministry.name}</b>
              <span>
                {ministry.kind === "church" ? "Church · post on the public porch for it" : `Ministry · ${ministry.typeName}`}
                {ministry.status === "waiting" ? " · waiting for approval" : ""}
              </span>
            </span>
            {actingId === ministry.id ? <span className="si-now">Now</span> : busy === ministry.id ? <span className="si-quiet">One moment…</span> : null}
          </button>
        ))}
        <Said text={error} bad />
        {!actingId ? (
          <Link to="/people/$userId" params={{ userId: me.id }} className="si-link si-centre" onClick={onClose}>
            My profile
          </Link>
        ) : null}
      </div>
    </Sheet>
  );
}

/** The whole app while acting as a ministry (or a church's public side): its own screen, impossible to mistake for "me". */
export function MinistryShell({ account, me }: { account: Account; me: Me }) {
  const [sheet, setSheet] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const ministry = account.acting;
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const viewing = pathname.startsWith("/porch/") ? Number(pathname.split("/")[2]) || 0 : 0;
  const manageAt = useRouterState({ select: (state) => state.location.search as { s?: string; f?: string } });
  // The server says whether this person may still act as it; if not, back to "me".
  useData(ministry ? `ministry-home:${ministry.id}` : null, async () => {
    const result = await ministryHome();
    if (!result.ok) void switchTo(0);
    return result;
  }, { fresh: 5 * 60_000, what: "the ministry" });
  if (!ministry) return null;
  const backToMe = () => {
    setLeaving(true);
    void switchTo(0).then((result) => {
      if (!result.ok) setLeaving(false);
    });
  };
  return (
    <main className="si-ministry">
      <div className="si-acting" role="status">
        <span>
          Acting as <b>{ministry.name}</b>
        </span>
        <button type="button" disabled={leaving} onClick={backToMe}>
          {leaving ? "One moment…" : "Continue as me"}
        </button>
      </div>
      <header className="si-ministry-top">
        <button type="button" className="si-badge is-big" aria-label={`${ministry.name}: switch who you're acting as`} onClick={() => setSheet(true)}>
          {initials(ministry.name)}
        </button>
        <div className="si-ministry-name">
          <p className="si-title">{ministry.name}</p>
          <p className="si-quiet">{ministry.kind === "church" ? "Church · its public side" : ministry.typeName ? `Ministry · ${ministry.typeName}` : "Ministry"}</p>
        </div>
        {/* 24 Dec 2026: the bell here too, so a ministry's admins hear about comments and reports while acting as it. */}
        <span className="si-bell">
          <Bell />
        </span>
        <button type="button" className="si-me" aria-label="Switch who you're acting as" onClick={() => setSheet(true)}>
          <Face name={me.name} imageUrl={me.imageUrl} id={me.id} size={40} />
        </button>
      </header>
      {/* 9 Dec 2026: the ministry's own screen is its Manage dashboard (Overview, Followers, Public
          page, Admin team). Its public page opens here too, without leaving "Acting as". */}
      <div className="si-ministry-body">
        {viewing ? (
          <div className="pp-column">
            <Link to="/manage" search={{ s: "public" } as never} className="si-back">
              ← Back to Manage
            </Link>
            <PorchPage porchId={viewing} member={false} />
          </div>
        ) : (
          <>
            <ManageScreen section={manageAt.s} filter={manageAt.f} />
            <div className="pp-column">
              <button type="button" className="ui-btn is-quiet si-wide" disabled={leaving} onClick={backToMe}>
                Continue as me
              </button>
            </div>
          </>
        )}
      </div>
      {sheet ? <ActAsSheet account={account} me={me} churchName={account.porchName} onClose={() => setSheet(false)} /> : null}
    </main>
  );
}

/** N7: the ministry's admins write to each other here (nobody else can read it). */
export function TeamMessages({ ministryName }: { ministryName: string }) {
  const team = useData("ministry-team", () => ministryTeamMessages(), { live: 15_000, what: "the team's messages" });
  const messages = team.data?.ok ? team.data.messages : [];
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function send(event: React.FormEvent) {
    event.preventDefault();
    if (!body.trim() || busy) return;
    setBusy(true);
    setError("");
    const result = await act("sign-in:team-message", () => sendMinistryTeamMessage({ data: { body } }), "That didn't send. Try again.");
    setBusy(false);
    if (!result.ok) return setError(result.error);
    setBody("");
    void refreshData("ministry-team");
  }
  return (
    <div className="ui-card pp-card">
      <p className="ui-label">Team messages</p>
      <p className="pp-hint">Only {ministryName}&apos;s admins can read and write here.</p>
      {messages.length ? (
        <div className="si-team">
          {messages.map((message) => (
            <div key={message.id} className={`si-team-msg${message.mine ? " is-mine" : ""}`}>
              <p className="si-team-who">
                {message.mine ? "You" : `@${message.name}`} <span className="si-quiet">· {formatWhen(message.at)}</span>
              </p>
              <p className="si-team-body">{message.body}</p>
            </div>
          ))}
        </div>
      ) : (
        <p className="pp-hint">No messages yet.</p>
      )}
      <form className="si-team-send" onSubmit={send}>
        <input className="ui-field" value={body} maxLength={1000} placeholder="Write to the team" aria-label="Write to the team" onChange={(event) => setBody(event.target.value)} />
        <button type="submit" className="ui-btn" disabled={busy || !body.trim()}>
          Send
        </button>
      </form>
      <Said text={error} bad />
    </div>
  );
}
