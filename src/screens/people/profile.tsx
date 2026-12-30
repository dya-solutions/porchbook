// R5 (18 Dec 2026): someone's page, written fresh (design-reference/Profile.dc.html).
// - Their photo (a tap opens it big), name, calls, role or team, "On the porch now", what they wrote
//   about themselves, Message, and their recent posts.
// - On my own page: change my photo, Edit profile, Your account, and the porches I run.
// - Church admins also see a member's details, and can take down a photo that isn't right.

import { ProfileServices } from "@/screens/tour/market";
import { useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { Mail } from "lucide-react";
import { CallButton } from "@/screens/calls/call-button";
import { PhotoViewer } from "@/ui/photo-viewer";
import { setData } from "@/lib/data/store";
import { updateMe } from "@/lib/porch/api";
import { removeFace } from "@/lib/porch/faces";
import { ROOM_META, clipWords, formatWhen, wordCount, type PersonPage, type Profile } from "@/lib/porch/model";
import { onlineState, usePorch } from "@/lib/porch/presence-store";
import { showPhone } from "@/lib/porch/phone";
import { act } from "@/ui/act";
import { CardShapes, EmptyNote, Face, LinkedText, Loaded, Said } from "@/ui/parts";
import { PostPhoto } from "@/screens/porch/post-card";
import { useMe } from "@/screens/porch/porch-data";
import { AccountCard } from "./account";
import { FacePicker } from "./face";
import { freshenPeople, personKey, useFounder, useMemberDetails, useMyPorches, usePerson } from "./people-data";

export function ProfileScreen({ userId }: { userId: string }) {
  const me = useMe();
  const page = usePerson(me.id, me.seed, userId);
  return (
    <div className="pp-column pp-profile">
      <Loaded state={page} shapes={<CardShapes count={3} label="Opening their page" />}>
        {(data) =>
          data.profile ? (
            <Person page={data} profile={data.profile} me={me.id} />
          ) : (
            <EmptyNote title="Nobody here yet" action={<Link to="/people" className="ui-btn is-quiet">Back to People</Link>}>
              That person hasn&apos;t joined Porchbook, or isn&apos;t in your church.
            </EmptyNote>
          )
        }
      </Loaded>
    </div>
  );
}

function Person({ page, profile, me }: { page: PersonPage; profile: Profile; me: string }) {
  usePorch(); // "On the porch now" follows the shared presence
  const [editing, setEditing] = useState(false);
  const self = page.isSelf;
  const sub = [profile.role, profile.team].filter(Boolean).join(" · ") || page.adminLevel || "";
  const online = !self ? onlineState(profile.userId) : null;
  return (
    <>
      <section className="ui-card pp-card pp-head">
        <div className="pp-head-top">
          {self ? <FacePicker name={profile.displayName} imageUrl={profile.imageUrl} /> : <TheirFace profile={profile} />}
          <div className="pp-head-words">
            <h1 className="pp-name">{profile.displayName}</h1>
            {sub ? <p className="pp-sub">{sub}</p> : null}
            {online ? (
              <p className="pp-online">
                <span className="pp-dot" aria-hidden="true" />
                {online === "dnd" ? "On the porch · do not disturb" : online === "idle" ? "On the porch · away for a while" : "On the porch now"}
              </p>
            ) : null}
          </div>
          {self ? null : (
            <span className="pp-head-calls">
              <CallButton userId={profile.userId} name={profile.displayName} />
              <CallButton video userId={profile.userId} name={profile.displayName} />
            </span>
          )}
        </div>
        <About label="Spiritual identity" text={profile.spiritualIdentity} />
        <About label="Spiritual responsibility" text={profile.spiritualResponsibility} />
        {self ? (
          editing ? (
            <EditProfile profile={profile} me={me} onDone={() => setEditing(false)} />
          ) : (
            <button type="button" className="ui-btn is-quiet pp-wide" onClick={() => setEditing(true)}>
              Edit profile
            </button>
          )
        ) : (
          <Link to="/messages/$userId" params={{ userId: profile.userId }} className="ui-btn pp-wide">
            <Mail size={18} aria-hidden="true" />
            Message
          </Link>
        )}
        {!self && profile.imageUrl ? <TakeDownPhoto me={me} userId={profile.userId} /> : null}
      </section>
      {self ? <AccountCard /> : null}
      {self ? <MyPorches me={me} /> : <MemberDetails me={me} userId={profile.userId} />}
      {/* 24 Dec 2026: their Porch Market services (their church only, while the Market is on). */}
      <ProfileServices userId={profile.userId} />
      <section className="pp-posts" aria-label="Recent posts">
        <h2 className="pp-h2">Recent posts</h2>
        {page.posts.length === 0 ? (
          <p className="pp-quiet">Nothing posted yet.</p>
        ) : (
          <ul className="pp-post-list">
            {page.posts.map((post) => (
              <li key={post.id} className="ui-card pp-post">
                <p className="pp-post-meta">
                  <b>{ROOM_META[post.room]?.label ?? "Post"}</b>
                  {" · "}
                  <time dateTime={post.createdAt}>{formatWhen(post.createdAt)}</time>
                  {post.reactionCount ? ` · ${post.reactionCount} ${post.reactionCount === 1 ? "reaction" : "reactions"}` : ""}
                  {post.commentCount ? ` · ${post.commentCount} ${post.commentCount === 1 ? "reply" : "replies"}` : ""}
                </p>
                {post.body.trim() ? <LinkedText text={post.body.trim()} className="pp-post-words" /> : null}
                {post.photo ? <PostPhoto src={post.photo} title={profile.displayName} /> : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

/** Their photo: a tap opens it big. */
function TheirFace({ profile }: { profile: Profile }) {
  const [open, setOpen] = useState(false);
  if (!profile.imageUrl) return <Face name={profile.displayName} imageUrl={null} id={profile.userId} size={76} />;
  return (
    <>
      <button type="button" className="pp-face-btn" aria-label={`See ${profile.displayName}'s photo`} onClick={() => setOpen(true)}>
        <Face name={profile.displayName} imageUrl={profile.imageUrl} id={profile.userId} size={76} />
      </button>
      {open ? <PhotoViewer src={profile.imageUrl} title={profile.displayName} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function About({ label, text }: { label: string; text: string }) {
  if (!text) return null;
  return (
    <div className="pp-about">
      <p className="ui-label">{label}</p>
      <p className="pp-about-words">{text}</p>
    </div>
  );
}

function EditProfile({ profile, me, onDone }: { profile: Profile; me: string; onDone: () => void }) {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [role, setRole] = useState(profile.role);
  const [team, setTeam] = useState(profile.team);
  const [identity, setIdentity] = useState(profile.spiritualIdentity);
  const [responsibility, setResponsibility] = useState(profile.spiritualResponsibility);
  const [said, setSaid] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setSaid("");
    const result = await act(
      "people:save-profile",
      () => updateMe({ data: { displayName, role, team, spiritualIdentity: identity, spiritualResponsibility: responsibility } }),
      "Your profile didn't save. Try again.",
    );
    setBusy(false);
    if (!result.ok) return setSaid(result.error);
    // Shows at once on my page, then everything showing my name is freshened.
    setData<PersonPage>(personKey(me, profile.userId), (old) => ({
      posts: old?.posts ?? [],
      isSelf: true,
      adminLevel: old?.adminLevel,
      profile: { ...profile, displayName: displayName.trim(), role, team, spiritualIdentity: identity, spiritualResponsibility: responsibility },
    }));
    freshenPeople();
    onDone();
  }

  return (
    <form className="pp-form" onSubmit={(event) => void save(event)}>
      <Line label="Name" value={displayName} onChange={setDisplayName} max={60} />
      <Line label="Role" value={role} onChange={setRole} max={60} hint="For example: Usher, Worship team" />
      <Line label="Team" value={team} onChange={setTeam} max={60} />
      <Words label="Spiritual identity" value={identity} onChange={setIdentity} />
      <Words label="Spiritual responsibility" value={responsibility} onChange={setResponsibility} />
      <Said text={said} bad />
      <div className="pp-actions">
        <button type="submit" className="ui-btn" disabled={busy || !displayName.trim()}>
          {busy ? "Saving…" : "Save profile"}
        </button>
        <button type="button" className="ui-btn is-quiet" disabled={busy} onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function Line({ label, value, onChange, max, hint }: { label: string; value: string; onChange: (value: string) => void; max: number; hint?: string }) {
  return (
    <label className="pp-field">
      <span className="ui-label">{label}</span>
      <input className="ui-field" value={value} maxLength={max} placeholder={hint} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

function Words({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="pp-field">
      <span className="ui-label">{label}</span>
      <textarea className="ui-field" rows={3} value={value} onChange={(event) => onChange(clipWords(event.target.value))} />
      <span className="pp-hint">{wordCount(value)} of 50 words</span>
    </label>
  );
}

/** Church admins, on someone else's page: take down a photo that isn't right (asks first). */
function TakeDownPhoto({ me, userId }: { me: string; userId: string }) {
  const founder = useFounder(me);
  const [sure, setSure] = useState(false);
  const [said, setSaid] = useState("");
  if (!founder.data) return null;
  async function remove() {
    const result = await act("people:remove-photo", () => removeFace({ data: { userId } }), "Couldn't take the photo down. Try again.");
    setSure(false);
    if (!result.ok) return setSaid(result.error);
    freshenPeople();
  }
  return (
    <div className="pp-takedown">
      {sure ? (
        <>
          <p className="pp-quiet">Take down their photo? They can add a new one.</p>
          <div className="pp-actions">
            <button type="button" className="ui-btn is-danger" onClick={() => void remove()}>
              Take it down
            </button>
            <button type="button" className="ui-btn is-quiet" onClick={() => setSure(false)}>
              Cancel
            </button>
          </div>
        </>
      ) : (
        <button type="button" className="pp-link" onClick={() => setSure(true)}>
          Remove their photo
        </button>
      )}
      <Said text={said} bad />
    </div>
  );
}

/** Church admins only: the details a member gave the church. */
function MemberDetails({ me, userId }: { me: string; userId: string }) {
  const details = useMemberDetails(me, userId);
  if (!details.data) return null;
  const { details: d, email } = details.data;
  return (
    <section className="ui-card pp-card">
      <p className="ui-label">Member details · admins only</p>
      <dl className="pp-dl">
        <dt>Full name</dt>
        <dd>{d.fullName || "Not given yet"}</dd>
        <dt>Phone</dt>
        <dd>{showPhone(d.phone) || "Not given yet"}</dd>
        <dt>City</dt>
        <dd>{d.city || "Not given yet"}</dd>
        <dt>Email</dt>
        <dd>{email}</dd>
      </dl>
    </section>
  );
}

const KIND: Record<string, string> = { church: "Church", ministry: "Ministry", fellowship: "Fellowship" };
const STATUS: Record<string, string> = { approved: "Open", pending: "Waiting for approval", waiting: "Waiting for approval", declined: "Not approved", paused: "Paused" };

/** The porches I run, and where each stands. */
function MyPorches({ me }: { me: string }) {
  const porches = useMyPorches(me);
  const list = porches.data ?? [];
  if (!list.length) return null;
  return (
    <section className="pp-section" aria-label="Your porches">
      <h2 className="pp-h2">Your porches</h2>
      <ul className="ui-card pp-list">
        {list.map((porch) => (
          <li key={porch.id} className="pp-row pp-porch">
            <span className="pp-row-words">
              <span className="pp-row-name">{porch.name}</span>
              <span className="pp-row-sub">
                {KIND[porch.kind] ?? "Porch"} · {STATUS[porch.status] ?? porch.status} · you&apos;re an admin
              </span>
            </span>
            <PorchOpen id={porch.id} kind={porch.kind} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function PorchOpen({ id, kind }: { id: number; kind: string }) {
  const [said, setSaid] = useState("");
  if (kind === "church") {
    return (
      <Link to="/manage" className="ui-btn is-quiet pp-small">
        Manage
      </Link>
    );
  }
  async function open() {
    const { actAs } = await import("@/lib/porch/porch-join");
    const result = await act("people:act-as", () => actAs({ data: { porchId: id } }), "Couldn't open that porch. Try again.");
    if (!result.ok) return setSaid(result.error);
    window.location.replace("/manage");
  }
  return (
    <span className="pp-open">
      <button type="button" className="ui-btn is-quiet pp-small" onClick={() => void open()}>
        Open
      </button>
      <Said text={said} bad />
    </span>
  );
}
