// R6 (18 Dec 2026): Manage → Settings, written fresh. A list; each setting opens on its own address
// (?s=settings&f=country …) with Back to the list: Country, Accent colour, Devotional, Admins, Branches,
// Sounds, Rhemaclip, Edit words, Storage.

import { useEffect, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { BookOpen, ChevronRight, Globe, GitBranch, HardDrive, Palette, PencilLine, Play, ShieldCheck, Volume2 } from "lucide-react";
import { refreshData, setData } from "@/lib/data/store";
import { useData } from "@/lib/data/use-data";
import { setPorchCountry, type ManageAccess } from "@/lib/porch/manage";
import { dialFor } from "@/lib/porch/phone";
import { setPorchAccent } from "@/lib/porch/porch-look";
import { ACCENTS, type AccentId } from "@/lib/porch/brand";
import { loadDevotionSetting, saveDevotionSetting, type DevotionSource } from "@/lib/porch/read";
import { applyLook, reloadPorchLook, usePorchLook } from "@/frame/look";
import { setEditingWords, useWordsState } from "@/components/porch/words";
import { act } from "@/ui/act";
import { CardShapes, EmptyNote, Loaded, Said } from "@/ui/parts";
import { CountryPicker } from "@/ui/country-picker";
import { useMe } from "@/screens/porch/porch-data";
import { DevotionalList } from "@/screens/read/devotion-form";
import { OfficeHead } from "@/screens/offices/office-parts";
import { AdminsPanel } from "./admins";
import { BranchesPanel } from "./branches";
import { RhemaSetter, SoundSetters } from "./sounds";
import { ChurchStorage } from "./storage";

const SETTINGS: { key: string; name: string; hint: string; icon: ReactNode }[] = [
  { key: "country", name: "Country", hint: "Where your church is; phone numbers get its country code", icon: <Globe size={20} /> },
  { key: "accent", name: "Accent colour", hint: "Your church's own colour, next to Porchbook's olive", icon: <Palette size={20} /> },
  { key: "devotional", name: "Devotional", hint: "What members read as Today's devotional", icon: <BookOpen size={20} /> },
  { key: "admins", name: "Admins", hint: "Who the admins are and what each level can do", icon: <ShieldCheck size={20} /> },
  { key: "branches", name: "Branches", hint: "Be a branch of a main church, or approve your branches", icon: <GitBranch size={20} /> },
  { key: "sounds", name: "Sounds", hint: "The small sounds members hear on buttons and messages", icon: <Volume2 size={20} /> },
  { key: "rhemaclip", name: "Rhemaclip", hint: "A short video clip shown at the top of the porch", icon: <Play size={20} /> },
  { key: "words", name: "Edit words", hint: "Change the words on headings and buttons", icon: <PencilLine size={20} /> },
  { key: "storage", name: "Storage", hint: "How much of your church's storage is used, and its biggest files", icon: <HardDrive size={20} /> },
];

const toList = { to: "/manage", search: { s: "settings" } };

export function SettingsPart({ filter, access }: { filter: string; access: ManageAccess }) {
  const open = SETTINGS.find((item) => item.key === filter);
  if (!open) {
    return (
      <div className="ui-card pp-menu">
        {SETTINGS.map((item) => (
          <Link key={item.key} to="/manage" search={{ s: "settings", f: item.key } as never} className="pp-menu-row">
            <span className="pp-menu-icon" aria-hidden="true">
              {item.icon}
            </span>
            <span className="pp-menu-words">
              <span className="pp-menu-name">{item.name}</span>
              <span className="pp-menu-hint">{item.key === "country" ? access.porch?.country || "Not set yet: set it so phone numbers get the right code" : item.hint}</span>
            </span>
            <ChevronRight size={18} className="pp-menu-go" aria-hidden="true" />
          </Link>
        ))}
      </div>
    );
  }
  return (
    <>
      <OfficeHead title={open.name} back={toList} />
      {open.key === "country" ? <CountrySetting saved={access.porch?.country ?? ""} /> : null}
      {open.key === "accent" ? <AccentSetting /> : null}
      {open.key === "devotional" ? (
        <>
          <p className="pp-lead">What members read as &quot;Today&apos;s devotional&quot; on the Read screen.</p>
          <DevotionSetting />
          <h2 className="pp-h2 pp-group">Your devotionals</h2>
          <DevotionalList />
        </>
      ) : null}
      {open.key === "admins" ? <AdminsPanel /> : null}
      {open.key === "branches" ? <BranchesPanel /> : null}
      {open.key === "sounds" ? <SoundSetters /> : null}
      {open.key === "rhemaclip" ? <RhemaSetter /> : null}
      {open.key === "words" ? <WordsSetting /> : null}
      {open.key === "storage" ? <ChurchStorage /> : null}
    </>
  );
}

/* ---------------- Country ---------------- */
function CountrySetting({ saved }: { saved: string }) {
  const [country, setCountry] = useState(saved);
  const [kept, setKept] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState({ text: "", bad: false });
  async function save() {
    setBusy(true);
    setSaid({ text: "", bad: false });
    const result = await act("manage:country", () => setPorchCountry({ data: { country } }), "That didn't save. Try again.");
    setBusy(false);
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    setKept(result.country);
    setSaid({ text: result.fixed ? `Saved. ${result.fixed} phone ${result.fixed === 1 ? "number" : "numbers"} saved without a code now start with ${dialFor(result.country)}.` : "Saved.", bad: false });
    void refreshData("manage:");
  }
  return (
    <div className="ui-card pp-card pp-form">
      {kept ? null : <p className="pp-words">Your church has no country yet. Set it so new members&apos; phone numbers start with your country&apos;s code, and numbers already saved without a code get it too.</p>}
      <CountryPicker value={country} onChange={setCountry} label="Your church's country" />
      <Said text={said.text} bad={said.bad} />
      <button type="button" className="ui-btn" disabled={busy || !country || country === kept} onClick={() => void save()}>
        {busy ? "Saving…" : "Save the country"}
      </button>
    </div>
  );
}

/* ---------------- Accent colour ---------------- */
function AccentSetting() {
  const look = usePorchLook();
  const [accent, setAccent] = useState<AccentId | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState({ text: "", bad: false });
  useEffect(() => {
    if (look) setAccent((now) => now ?? look.accent ?? "gold");
  }, [look]);
  if (!look) return <CardShapes count={2} label="Opening the colours" />;
  if (!look.admin) return <EmptyNote title="Only your church's admins change its colour" />;
  async function choose(id: AccentId) {
    if (busy || !look || id === accent) return;
    const before = accent;
    setAccent(id);
    applyLook({ ...look, accent: id });
    setBusy(true);
    setSaid({ text: "", bad: false });
    const result = await act("manage:accent", () => setPorchAccent({ data: { accent: id } }), "The colour didn't save. Try again.");
    setBusy(false);
    if (!result.ok) {
      setAccent(before);
      applyLook(look);
      return setSaid({ text: result.error, bad: true });
    }
    reloadPorchLook();
    setSaid({ text: `Everyone in ${look.shortName} now sees ${ACCENTS.find((item) => item.id === id)?.name}.`, bad: false });
  }
  return (
    <>
      <p className="pp-lead">Porchbook&apos;s olive is always the frame. Your church&apos;s accent colours its own touches: its name badge, pinned announcements, office icons, room chips, reactions and badges. Each member chooses Light or Dark for themselves.</p>
      <div className="mg-accents" role="radiogroup" aria-label="Accent colour">
        {ACCENTS.map((item) => (
          <button key={item.id} type="button" role="radio" aria-checked={accent === item.id} className={`ui-card mg-accent${accent === item.id ? " is-on" : ""}`} onClick={() => void choose(item.id)}>
            <i style={{ background: look.mode === "dark" ? item.dark : item.light }} aria-hidden="true" />
            <span className="pp-row-name">{item.name}</span>
          </button>
        ))}
      </div>
      <div className="ui-card mg-preview" aria-hidden="true">
        <span className="mg-preview-badge">{look.initials}</span>
        <span className="ui-chip is-on mg-preview-chip">Inspire</span>
        <span className="mg-preview-count">3</span>
        <span className="ui-btn">Button (always olive)</span>
      </div>
      <Said text={said.text} bad={said.bad} />
    </>
  );
}

/* ---------------- Devotional ---------------- */
function DevotionSetting() {
  const me = useMe();
  const dataKey = `manage:devotion:${me.id}`;
  const setting = useData(me.id ? dataKey : null, () => loadDevotionSetting(), { what: "the devotional setting" });
  return <Loaded state={setting} shapes={<CardShapes count={1} label="Opening the devotional setting" />}>{(data) => <DevotionChoice loaded={data} dataKey={dataKey} />}</Loaded>;
}

type DevotionLoaded = Awaited<ReturnType<typeof loadDevotionSetting>>;

function DevotionChoice({ loaded, dataKey }: { loaded: DevotionLoaded; dataKey: string }) {
  const [source, setSource] = useState<DevotionSource>(loaded.source);
  const [link, setLink] = useState(loaded.link);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState({ text: "", bad: false });
  const choices: { key: DevotionSource; name: string; hint: string }[] = [
    ...(loaded.canFollowPhaneroo ? [{ key: "phaneroo" as const, name: "Phaneroo's daily devotional", hint: "From phaneroo.org. It changes by itself each morning" }] : []),
    { key: "none", name: "No devotional", hint: "The Read screen doesn't show one" },
    { key: "own", name: "Our own", hint: "Written by your admins, one for each day" },
    { key: "link", name: "A website", hint: "Your church's devotional page on the internet" },
  ];
  async function save() {
    setBusy(true);
    setSaid({ text: "", bad: false });
    const result = await act("manage:devotion", () => saveDevotionSetting({ data: { source, link, title: loaded.title, text: loaded.text } }), "That didn't save. Try again.");
    setBusy(false);
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    setData<DevotionLoaded>(dataKey, (old) => ({ ...(old ?? loaded), source, link }));
    void refreshData("read:");
    setSaid({ text: "Saved. Members see it on the Read screen.", bad: false });
  }
  return (
    <div className="ui-card pp-card pp-form">
      <div className="mg-choices" role="radiogroup" aria-label="Devotional">
        {choices.map((choice) => (
          <label key={choice.key} className={`mg-choice${source === choice.key ? " is-on" : ""}`}>
            <input type="radio" name="devotion-source" checked={source === choice.key} onChange={() => setSource(choice.key)} />
            <span className="pp-menu-words">
              <span className="pp-setting-name">{choice.name}</span>
              <span className="pp-menu-hint">{choice.hint}</span>
            </span>
          </label>
        ))}
      </div>
      {source === "link" ? (
        <label className="pp-field">
          <span className="ui-label">Website address</span>
          <input className="ui-field" value={link} onChange={(event) => setLink(event.target.value)} placeholder="https://" inputMode="url" />
        </label>
      ) : null}
      {source === "own" ? <p className="pp-hint">Write your devotionals in the list below, one for each day (writing one chooses &quot;Our own&quot; by itself).</p> : null}
      <Said text={said.text} bad={said.bad} />
      <button type="button" className="ui-btn" disabled={busy} onClick={() => void save()}>
        {busy ? "Saving…" : "Save devotional"}
      </button>
    </div>
  );
}

/* ---------------- Edit words ---------------- */
function WordsSetting() {
  const { editing } = useWordsState();
  return (
    <div className="ui-card pp-card">
      <p className="pp-words">Turn this on, then go to any screen: the words you can change are outlined. Press and hold one to type new words. Everyone in your church sees them.</p>
      <span className="pp-switch-row">
        <span className="pp-menu-words">
          <span className="pp-setting-name">Edit words</span>
          <span className="pp-menu-hint">{editing ? "On: words you can change are outlined" : "Off"}</span>
        </span>
        <button type="button" role="switch" aria-checked={editing} aria-label="Edit words" className="pp-switch" onClick={() => setEditingWords(!editing)} />
      </span>
    </div>
  );
}
