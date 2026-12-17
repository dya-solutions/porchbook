// R5 (18 Dec 2026): My details, written fresh. What my church keeps about me (full name, phone, city,
// each with why it's asked), my username and "show my church" for the public porch, Leave this church
// and Delete my account (both ask first and say plainly what happens).

import { useEffect, useRef, useState, type FormEvent } from "react";
import { capitalWords } from "@/lib/porch/capitals";
import { DIAL, DIAL_CHOICES, dialFor, fullPhone, pickerParts } from "@/lib/porch/phone";
import { DETAIL_FIELDS, leaveChurch, saveMyDetails, setHideChurch, setUsername, type MemberDetails } from "@/lib/porch/membership";
import { deleteAccountCheck, deleteMyAccount } from "@/lib/porch/account-delete";
import { refreshData, setData } from "@/lib/data/store";
import { reloadAccount } from "@/components/porch/account-screens";
import { act } from "@/ui/act";
import { CardShapes, Loaded, Said } from "@/ui/parts";
import { useMe } from "@/screens/porch/porch-data";
import { useMyDetails } from "./people-data";

type Mine = NonNullable<ReturnType<typeof useMyDetails>["data"]>;

export function MyDetailsScreen() {
  const me = useMe();
  const mine = useMyDetails(me.id);
  // Opened from "Leave this church": go to that part once it's on screen.
  useEffect(() => {
    if (!mine.data || typeof window === "undefined" || !window.location.hash) return;
    document.getElementById(window.location.hash.slice(1))?.scrollIntoView({ block: "start" });
  }, [mine.data]);
  return (
    <div className="pp-column pp-details">
      <h1 className="pp-h1">My details</h1>
      <p className="pp-lead">Only you and your church&apos;s admins can see your full name, phone and city. They are deleted if you leave your church.</p>
      <Loaded state={mine} shapes={<CardShapes count={3} label="Opening your details" />}>
        {(data) => (
          <>
            {data.member && data.details ? (
              <ChurchDetails me={me.id} start={data.details} country={data.country} />
            ) : (
              <p className="ui-card pp-card pp-quiet">Your church keeps these details once you&apos;re a member.</p>
            )}
            <PublicSide me={me.id} data={data} />
            {data.member && data.porchName ? <LeaveChurch churchName={data.porchName} /> : null}
            <DeleteAccount />
          </>
        )}
      </Loaded>
    </div>
  );
}

function ChurchDetails({ me, start, country }: { me: string; start: MemberDetails; country: string }) {
  const [details, setDetails] = useState(start);
  const [said, setSaid] = useState({ text: "", bad: false });
  const [busy, setBusy] = useState(false);
  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setSaid({ text: "", bad: false });
    const result = await act("people:save-details", () => saveMyDetails({ data: details }), "Your details didn't save. Try again.");
    setBusy(false);
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    setDetails(result.details);
    setData<Mine>(`people:mine:${me}`, (old) => ({ ...(old as Mine), details: result.details }));
    setSaid({ text: "Saved.", bad: false });
    // The frame's account (it asks for missing details) and every page showing my name freshen.
    reloadAccount();
    void refreshData("people:");
  }
  return (
    <form className="ui-card pp-card pp-form" onSubmit={(event) => void save(event)}>
      <DetailsFields details={details} onChange={setDetails} country={country} />
      <Said text={said.text} bad={said.bad} />
      <button type="submit" className="ui-btn" disabled={busy}>
        {busy ? "Saving…" : "Save my details"}
      </button>
    </form>
  );
}

/** Full name, phone (with its country code) and city, each with one line saying why it's asked. */
export function DetailsFields({ details, onChange, country = "" }: { details: MemberDetails; onChange: (next: MemberDetails) => void; country?: string }) {
  return (
    <>
      {DETAIL_FIELDS.map((field) =>
        field.key === "phone" ? (
          <div key={field.key} className="pp-field">
            <label className="ui-label" htmlFor="pp-phone-number">
              {field.label}
            </label>
            <span className="pp-hint">{field.why}</span>
            <PhoneField value={details.phone} homeCountry={country} onChange={(phone) => onChange({ ...details, phone })} />
          </div>
        ) : (
          <label key={field.key} className="pp-field">
            <span className="ui-label">{field.label}</span>
            <span className="pp-hint">{field.why}</span>
            <input
              className="ui-field"
              value={details[field.key]}
              maxLength={field.key === "city" ? 60 : 80}
              autoCapitalize="words"
              autoComplete={field.key === "fullName" ? "name" : "address-level2"}
              placeholder={field.key === "city" ? "e.g. Mbarara" : "First and last name"}
              onChange={(event) => onChange({ ...details, [field.key]: event.target.value })}
              onBlur={(event) => {
                const fixed = capitalWords(event.target.value.trim());
                if (fixed !== details[field.key]) onChange({ ...details, [field.key]: fixed });
              }}
            />
          </label>
        ),
      )}
    </>
  );
}

/** A phone number with its country code; the code starts at the church's country. */
function PhoneField({ value, homeCountry, onChange }: { value: string; homeCountry: string; onChange: (phone: string) => void }) {
  const [parts, setParts] = useState(() => pickerParts(value, homeCountry));
  const sent = useRef(value);
  useEffect(() => {
    if (value === sent.current && parts.country) return;
    sent.current = value;
    setParts(pickerParts(value, homeCountry));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, homeCountry]);
  function change(next: { country: string; national: string }) {
    setParts(next);
    const typed = next.national.trim();
    const code = DIAL[next.country];
    const phone = !typed ? "" : typed.startsWith("+") || !code ? typed : `+${code} ${typed.replace(/^0+/, "")}`;
    sent.current = phone;
    onChange(phone);
  }
  const code = DIAL[parts.country];
  return (
    <div className="pp-phone">
      <span className="pp-phone-code">
        <span aria-hidden="true">{code ? `+${code}` : "Code"} ▾</span>
        <select aria-label="Country code" value={parts.country} onChange={(event) => change({ ...parts, country: event.target.value })}>
          {parts.country ? null : <option value="">Choose the country</option>}
          {DIAL_CHOICES.map((choice) => (
            <option key={choice.country} value={choice.country}>
              {choice.country} (+{choice.code})
            </option>
          ))}
        </select>
      </span>
      <input
        id="pp-phone-number"
        className="ui-field"
        value={parts.national}
        maxLength={24}
        inputMode="tel"
        autoComplete="tel-national"
        placeholder="700 000 103"
        onChange={(event) => change({ ...parts, national: event.target.value })}
        onBlur={() => {
          const full = fullPhone(value, dialFor(parts.country));
          if (full && full !== value) {
            sent.current = full;
            setParts(pickerParts(full, parts.country));
            onChange(full);
          }
        }}
      />
    </div>
  );
}

/** My username and "show my church" on the public porch. */
function PublicSide({ me, data }: { me: string; data: Mine }) {
  const [username, setName] = useState(data.username);
  const [hide, setHide] = useState(data.hideChurch);
  const [said, setSaid] = useState({ text: "", bad: false });
  const [switchSaid, setSwitchSaid] = useState("");
  async function saveName(event: FormEvent) {
    event.preventDefault();
    const result = await act("people:username", () => setUsername({ data: { username } }), "Your username didn't save. Try again.");
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    setName(result.username);
    setData<Mine>(`people:mine:${me}`, (old) => ({ ...(old as Mine), username: result.username }));
    setSaid({ text: result.username ? `Saved: @${result.username}` : "Username removed.", bad: false });
  }
  async function toggle() {
    const next = !hide;
    setHide(next);
    setSwitchSaid("");
    const result = await act("people:hide-church", () => setHideChurch({ data: { hide: next } }), "That didn't change. Try again.");
    if (!result.ok) {
      setHide(!next);
      setSwitchSaid(result.error);
      return;
    }
    setData<Mine>(`people:mine:${me}`, (old) => ({ ...(old as Mine), hideChurch: next }));
  }
  return (
    <section className="pp-section" aria-label="On the public porch">
      <p className="ui-label pp-group">On the public porch</p>
      <form className="ui-card pp-card pp-form" onSubmit={(event) => void saveName(event)}>
        <label className="pp-field">
          <span className="ui-label">Username (optional)</span>
          <span className="pp-hint">Shown with your reactions on the public porch. Without one, your full name is shown.</span>
          <input className="ui-field" value={username} maxLength={20} placeholder="e.g. grace.k" autoCapitalize="none" spellCheck={false} onChange={(event) => setName(event.target.value.toLowerCase())} />
        </label>
        <Said text={said.text} bad={said.bad} />
        <button type="submit" className="ui-btn is-quiet">
          Save username
        </button>
        <div className="pp-switch-row">
          <span className="pp-menu-words">
            <span className="pp-setting-name">Show my church with my reactions</span>
            <span className="pp-menu-hint">{hide ? "Your church is hidden on public reactions." : "Public reactions show the church you belong to."}</span>
          </span>
          <button type="button" role="switch" aria-checked={!hide} aria-label="Show my church with my reactions" className="pp-switch" onClick={() => void toggle()} />
        </div>
        <Said text={switchSaid} bad />
      </form>
    </section>
  );
}

/** Leave this church: says plainly what happens, and asks first. */
function LeaveChurch({ churchName }: { churchName: string }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  async function leave() {
    setBusy(true);
    setSaid("");
    const result = await act("people:leave-church", () => leaveChurch(), "That didn't go through. Try again.");
    setBusy(false);
    if (!result.ok) return setSaid(result.error);
    window.location.replace("/?room=all");
  }
  return (
    <section id="leave" className="pp-section" aria-label="Your church">
      <p className="ui-label pp-group">Your church</p>
      <div className="ui-card pp-card pp-form">
        {!asking ? (
          <>
            <p className="pp-words">
              You&apos;re a member of <strong>{churchName}</strong>. A person belongs to one church; to join another, leave this one first.
            </p>
            <button type="button" className="ui-btn is-quiet" onClick={() => setAsking(true)}>
              Leave this church
            </button>
          </>
        ) : (
          <>
            <p className="pp-ask">Leave {churchName}?</p>
            <ul className="pp-points">
              <li>
                <strong>Your posts, comments and messages stay</strong> in {churchName}&apos;s porch, under your name. You won&apos;t be able to see them after you leave.
              </li>
              <li>
                <strong>The details you gave {churchName}</strong> (full name, phone and city) <strong>are deleted</strong>, and so is your Serve form.
              </li>
              <li>
                If you&apos;re an admin or head an office there, <strong>that ends</strong>.
              </li>
              <li>Your account, your username and the porches you run stay. You can join another church with its invite code. Coming back to {churchName} needs its admins&apos; yes again.</li>
            </ul>
            <Said text={said} bad />
            <div className="pp-actions">
              <button type="button" className="ui-btn is-danger" disabled={busy} onClick={() => void leave()}>
                {busy ? "Leaving…" : "Yes, leave"}
              </button>
              <button type="button" className="ui-btn is-quiet" disabled={busy} onClick={() => setAsking(false)}>
                Stay
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}

/** Delete my account: says plainly what goes and what stays, and needs my password and a tick. */
function DeleteAccount() {
  const [step, setStep] = useState<"" | "blocked" | "asking">("");
  const [blocked, setBlocked] = useState("");
  const [password, setPassword] = useState("");
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  async function open() {
    setSaid("");
    const check = await act("people:delete-check", () => deleteAccountCheck().then((r) => (r.ok ? r : { ok: true as const, blocked: r.reason }) as { ok: true; blocked?: string }), "Couldn't check that just now. Try again.");
    if (!check.ok) return setSaid(check.error);
    setBlocked(check.blocked ?? "");
    setStep(check.blocked ? "blocked" : "asking");
  }
  async function remove(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setSaid("");
    const result = await act("people:delete-account", () => deleteMyAccount({ data: { password, confirm: sure } }), "That didn't go through. Try again.");
    setBusy(false);
    if (!result.ok) return setSaid(result.error);
    window.location.replace("/login");
  }
  return (
    <section id="delete-account" className="pp-section" aria-label="Delete my account">
      <p className="ui-label pp-group">Delete my account</p>
      <div className="ui-card pp-card pp-form">
        {step === "" ? (
          <>
            <p className="pp-words">Delete your Porchbook account and the personal details we keep about you.</p>
            <Said text={said} bad />
            <button type="button" className="ui-btn is-quiet" onClick={() => void open()}>
              Delete my account
            </button>
          </>
        ) : step === "blocked" ? (
          <>
            <p className="pp-ask">Not yet</p>
            <p className="pp-words">{blocked}</p>
            <button type="button" className="ui-btn is-quiet" onClick={() => setStep("")}>
              OK
            </button>
          </>
        ) : (
          <form className="pp-form" onSubmit={(event) => void remove(event)}>
            <p className="pp-ask">Delete your account for good?</p>
            <ul className="pp-points">
              <li>
                <strong>Deleted:</strong> your email, username, profile picture, the details you gave your church (full name, phone and city), your Serve form, your follows and reactions, and any admin role.
              </li>
              <li>
                <strong>Stays:</strong> what you posted, commented or sent in your church&apos;s porch, now shown as &quot;A former member&quot;.
              </li>
              <li>
                <strong>This can&apos;t be undone.</strong> You&apos;ll be signed out on every phone. You can make a new account with the same email later, starting fresh.
              </li>
            </ul>
            <label className="pp-field">
              <span className="ui-label">Your password</span>
              <input className="ui-field" type="password" value={password} autoComplete="current-password" onChange={(event) => setPassword(event.target.value)} />
            </label>
            <label className="pp-tick">
              <input type="checkbox" checked={sure} onChange={(event) => setSure(event.target.checked)} />
              <span>Yes, I&apos;m sure. Delete my account.</span>
            </label>
            <Said text={said} bad />
            <div className="pp-actions">
              <button type="submit" className="ui-btn is-danger" disabled={busy || !sure || !password}>
                {busy ? "Deleting…" : "Delete my account"}
              </button>
              <button type="button" className="ui-btn is-quiet" disabled={busy} onClick={() => setStep("")}>
                Keep my account
              </button>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
