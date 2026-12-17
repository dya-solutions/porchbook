// R4 (17 Dec 2026): ⇄ Other versions, written fresh. The verse you picked, in another version, on the
// website the church chose for it. A full-screen layer over the Bible (Back returns to the Bible).
// In the Porchbook Android app the page is the app's own window placed over this layer (so every site
// opens, and it can land on the verse); in a browser it's a frame. Admins choose the versions (⚙) and,
// in the app, where each opens (📍 Start here). ☀ changes the page's light; kept as a phone setting.

import { useEffect, useRef, useState } from "react";
import { ChevronLeft } from "lucide-react";
import { useBackLayer } from "@/lib/porch/back-stack";
import { setting } from "@/lib/data/phone";
import { peek, refreshData, setData } from "@/lib/data/store";
import { bookCode, linkCarriesVerse, saveBibleSites, setBibleSiteStart, siteLink, type BibleSite } from "@/lib/porch/bible-sites";
import { act } from "@/ui/act";
import { Said } from "@/ui/parts";
import { ProblemNote } from "@/frame/problem";
import { sitesKey, useBibleSites, type Sites } from "./read-data";
import { useSaid } from "./read-parts";

/** The Porchbook Android app's window (each newer app version adds a little). */
type AppWindow = {
  open: (url: string, top: number) => void;
  move: (top: number) => void;
  close: () => void;
  go?: (url: string, top: number, start: string) => void;
  mark?: () => void;
  verse?: (url: string, top: number, start: string, verse: number, code: string, chapter: number) => void;
  verseTyped?: (url: string, top: number, start: string, verse: number, code: string, chapter: number, ref: string) => void;
  look?: (filter: string) => void;
};
const appWindow = () => (window as unknown as { PorchWindow?: AppWindow }).PorchWindow ?? null;

type Look = { bright: number; contrast: number; warm: number; tint: number; colour: number; sharp: number };
const LOOK = "porch-bibles-look";
const PLAIN: Look = { bright: 100, contrast: 100, warm: 0, tint: 0, colour: 100, sharp: 0 };
const SLIDERS: { key: keyof Look; label: string; min: number; max: number }[] = [
  { key: "bright", label: "Brighter / darker", min: 40, max: 170 },
  { key: "contrast", label: "Contrast", min: 50, max: 160 },
  { key: "warm", label: "Warmth", min: 0, max: 80 },
  { key: "tint", label: "Tint", min: -180, max: 180 },
  { key: "colour", label: "Colour", min: 0, max: 200 },
  { key: "sharp", label: "Sharpness", min: 0, max: 100 },
];
function readLook(): Look {
  try {
    return { ...PLAIN, ...(JSON.parse(setting.get(LOOK) || "{}") as Partial<Look>) };
  } catch {
    return PLAIN; // an unreadable setting: the plain look
  }
}
function filterOf(l: Look) {
  const plain = l.bright === 100 && l.contrast === 100 && l.warm === 0 && l.tint === 0 && l.colour === 100;
  return [l.sharp > 0 ? `url(#rd-sharp-${l.sharp})` : "", plain ? "" : `brightness(${l.bright}%) contrast(${l.contrast}%) sepia(${l.warm}%) saturate(${l.colour}%) hue-rotate(${l.tint}deg)`].filter(Boolean).join(" ");
}
/** CSS has no sharpen of its own: a small sharpening kernel. */
const sharpKernel = (n: number) => {
  const k = (n / 100) * 0.9;
  return `0 ${-k} 0 ${-k} ${1 + 4 * k} ${-k} 0 ${-k} 0`;
};

export function BibleSites({ me, book, chapter, verse, onClose }: { me: string; book: { number: number; name: string }; chapter: number; verse: number; onClose: () => void }) {
  const list = useBibleSites(me, true);
  const sites = list.data?.sites ?? null;
  const canEdit = list.data?.canEdit ?? false;
  const [pick, setPick] = useState(0);
  const [editing, setEditing] = useState(false);
  const [look, setLook] = useState<Look>(PLAIN);
  const [lookOpen, setLookOpen] = useState(false);
  const [loaded, setLoaded] = useState("");
  const said = useSaid();
  const page = useRef<HTMLDivElement>(null);
  const native = typeof window === "undefined" ? null : appWindow();
  const canStart = Boolean(native?.go && native?.mark);

  useEffect(() => setLook(readLook()), []);
  useEffect(() => {
    if (sites && !sites.length && canEdit) setEditing(true);
  }, [sites, canEdit]);

  const site = sites?.length ? sites[Math.min(pick, sites.length - 1)] : undefined;
  const url = site ? siteLink(site.url, book, chapter, verse) : "";
  const filter = filterOf(look);
  const top = () => Math.round(page.current?.getBoundingClientRect().top ?? window.innerHeight / 2);

  useBackLayer(true, onClose, "bible:versions");

  // The look is a phone setting; the app's window is told too.
  useEffect(() => {
    setting.set(LOOK, JSON.stringify(look));
    native?.look?.(filter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, url]);

  // In the app: its window sits exactly over the page area, and lands on the verse.
  useEffect(() => {
    if (!native) return;
    if (editing || !url || !site) return native.close();
    const at = top();
    const start = site.startText ?? "";
    if (!linkCarriesVerse(site.url) && native.verseTyped) native.verseTyped(url, at, start, verse, bookCode(book.number), chapter, `${book.name} ${chapter}:${verse}`);
    else if (native.verse) native.verse(url, at, start, verse, bookCode(book.number), chapter);
    else if (canStart && native.go) native.go(url, at, start);
    else native.open(url, at);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [native, url, editing, site?.startText, verse]);

  // The ☀ panel, the phone turning or the keyboard move the page area: keep the app's window over it.
  useEffect(() => {
    if (!native) return;
    const fit = () => native.move(top());
    const frame = window.requestAnimationFrame(fit);
    window.addEventListener("resize", fit);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", fit);
    };
  }, [native, lookOpen]);

  // The app tells the page when its window closes (the phone's Back) and when 📍 read the words at the top.
  const latest = useRef({ onClose, site });
  latest.current = { onClose, site };
  useEffect(() => {
    const w = window as unknown as { __porchWindow?: (what: string, words?: string) => void };
    w.__porchWindow = (what, words) => {
      if (what === "closed") latest.current.onClose();
      if (what === "mark") void keepStart(words ?? "");
    };
    return () => {
      w.__porchWindow = undefined;
      appWindow()?.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** 📍 Start here: this version opens at the words at the top of the window, for everyone. */
  async function keepStart(words: string) {
    const now = latest.current.site;
    const text = words.replace(/\s+/g, " ").trim();
    if (!now) return;
    if (!text) return said.show("Couldn't find words there. Scroll a little and tap 📍 again.");
    const result = await act("read:site-start", () => setBibleSiteStart({ data: { id: now.id, text } }), "That didn't save. Try again.");
    if (!result.ok) return said.show(result.error);
    if (peek<Sites>(sitesKey(me)).data) setData<Sites>(sitesKey(me), (old) => ({ ...old!, sites: old!.sites.map((s) => (s.id === now.id ? { ...s, startText: text } : s)) }));
    said.show(`📍 ${now.label} now opens at “${text}” for everyone.`);
  }

  return (
    <div className="rd-sites" role="dialog" aria-label={`${book.name} ${chapter}:${verse} in other versions`}>
      <div className="rd-sites-top">
        <button type="button" className="rd-sites-back" onClick={onClose}>
          <ChevronLeft size={20} aria-hidden="true" />
          Bible
        </button>
        <b>
          ⇄ {book.name} {chapter}:{verse}
        </b>
        {!editing && site ? (
          <button type="button" className={`rd-round${lookOpen ? " is-on" : ""}`} onClick={() => setLookOpen((o) => !o)} aria-label="The page's light: brighter, darker, warmer" aria-expanded={lookOpen}>
            ☀
          </button>
        ) : null}
        {canEdit && canStart && !editing && site ? (
          <button type="button" className="rd-round" onClick={() => native?.mark?.()} aria-label="Start here: this version opens at this spot for everyone">
            📍
          </button>
        ) : null}
      </div>
      <Said text={said.text} />
      {editing ? (
        <SitesEditor
          me={me}
          sites={sites ?? []}
          onDone={() => {
            setPick(0);
            setEditing(false);
          }}
        />
      ) : (
        <>
          {sites?.length || canEdit ? (
            <div className="rd-sites-tabs" role="tablist" aria-label="Versions">
              {(sites ?? []).map((s, i) => (
                <button key={s.id} type="button" role="tab" aria-selected={i === pick} className={i === pick ? "is-on" : ""} onClick={() => setPick(i)}>
                  {s.label}
                </button>
              ))}
              {canEdit ? (
                <button type="button" className="rd-round" onClick={() => setEditing(true)} aria-label="Choose the versions and their websites">
                  ⚙
                </button>
              ) : null}
            </div>
          ) : null}
          {look.sharp > 0 ? (
            <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
              <filter id={`rd-sharp-${look.sharp}`}>
                <feConvolveMatrix order="3" kernelMatrix={sharpKernel(look.sharp)} preserveAlpha="true" />
              </filter>
            </svg>
          ) : null}
          {lookOpen ? (
            <div className="rd-sites-look">
              {SLIDERS.map((s) => (
                <label key={s.key}>
                  <span>{s.label}</span>
                  <input type="range" min={s.min} max={s.max} value={look[s.key]} onChange={(e) => setLook((l) => ({ ...l, [s.key]: Number(e.target.value) }))} />
                </label>
              ))}
              <button type="button" className="ui-btn is-quiet" onClick={() => setLook(PLAIN)}>
                Reset
              </button>
            </div>
          ) : null}
          <div ref={page} className="rd-sites-page">
            {list.status === "problem" && !sites ? (
              <ProblemNote words={list.problem ?? "Couldn't open the other versions."} onRetry={list.retry} />
            ) : !sites ? (
              <p className="rd-quiet rd-sites-note" role="status">
                Opening the versions…
              </p>
            ) : !sites.length ? (
              <p className="rd-quiet rd-sites-note">No other versions yet.</p>
            ) : native ? null : typeof navigator !== "undefined" && navigator.onLine === false ? (
              <p className="rd-quiet rd-sites-note">No data. Other versions need a connection.</p>
            ) : (
              <>
                {loaded !== url ? (
                  <p className="rd-quiet rd-sites-note" role="status">
                    Opening {site?.label}…
                  </p>
                ) : null}
                <iframe key={url} src={url} style={filter ? { filter } : undefined} title={`${site?.label} · ${book.name} ${chapter}:${verse}`} referrerPolicy="strict-origin-when-cross-origin" onLoad={() => setLoaded(url)} />
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}

/** Admins: each version's name and the website it opens. */
function SitesEditor({ me, sites, onDone }: { me: string; sites: BibleSite[]; onDone: () => void }) {
  const [rows, setRows] = useState(() => (sites.length ? sites.map((s) => ({ label: s.label, url: s.url, startText: s.startText })) : [{ label: "", url: "", startText: "" }]));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (i: number, key: "label" | "url" | "startText", value: string) => setRows((all) => all.map((r, j) => (j === i ? { ...r, [key]: value } : r)));

  async function save() {
    const clean = rows.map((r) => ({ label: r.label.trim(), url: r.url.trim(), startText: r.startText })).filter((r) => r.label || r.url);
    if (clean.some((r) => !r.label || !/^https:\/\/\S+$/i.test(r.url))) return setError("Each version needs a name and a link starting with https://");
    setBusy(true);
    setError("");
    const result = await act("read:sites-save", () => saveBibleSites({ data: { sites: clean } }), "That didn't save. Try again.");
    setBusy(false);
    if (!result.ok) return setError(result.error);
    await refreshData(sitesKey(me));
    onDone();
  }

  return (
    <div className="rd-sites-edit">
      <p className="rd-quiet">
        Choose the versions and the website each one opens. Put the verse in the link with <code>{"{book}"}</code> <code>{"{ch}"}</code> <code>{"{v}"}</code>, or <code>{"{code}"}</code> (JHN) and <code>{"{ref}"}</code> (John 3:16). In the Porchbook app, scroll a version to a spot and tap 📍 to make it open there. Only admins see this.
      </p>
      {rows.map((row, i) => (
        <div key={i} className="rd-sites-row">
          <input className="ui-field" value={row.label} onChange={(e) => set(i, "label", e.target.value)} placeholder="Name, e.g. MSG" aria-label={`Version ${i + 1} name`} maxLength={24} />
          <input className="ui-field" value={row.url} onChange={(e) => set(i, "url", e.target.value)} placeholder="https://…{book}…{ch}…{v}" aria-label={`Version ${i + 1} link`} inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false} />
          <button type="button" className="rd-round" onClick={() => setRows((all) => all.filter((_, j) => j !== i))} aria-label={`Remove version ${i + 1}`}>
            −
          </button>
          {row.startText ? (
            <p className="rd-quiet">
              📍 Opens at “{row.startText}”{" "}
              <button type="button" className="rd-link" onClick={() => set(i, "startText", "")}>
                Clear
              </button>
            </p>
          ) : null}
        </div>
      ))}
      {error ? <Said text={error} bad /> : null}
      <div className="rd-btns">
        <button type="button" className="ui-btn is-quiet" onClick={() => setRows((all) => [...all, { label: "", url: "", startText: "" }])} disabled={rows.length >= 20}>
          + Add a version
        </button>
        <button type="button" className="ui-btn" onClick={() => void save()} disabled={busy}>
          {busy ? "Saving…" : "Save"}
        </button>
      </div>
    </div>
  );
}
