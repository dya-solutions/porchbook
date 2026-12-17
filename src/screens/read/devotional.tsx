// R4 (17 Dec 2026): Today's devotional, written fresh.
// - From a website (Phaneroo's daily devotional, or the church's own link): the English reading kept
//   on the phone (fetched quietly while Porchbook is open, so it opens at once and with no data), the
//   day's picture at the top, the opening scripture as a card, earlier days (the last 7 kept), and
//   Runyankore / Luganda (machine translated, or the church's own copy; admins check and approve).
// - The church's own: today's (or the latest before it), "Previous days", and Write devotional.
// Text size and reading look are shared with the Bible and books.

import { useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { ChevronRight, Share2 } from "lucide-react";
import { useData } from "@/lib/data/use-data";
import { refreshData } from "@/lib/data/store";
import { addOwnDevotion, approveRunyankore, devotionRunyankore } from "@/lib/porch/devotion-runyankore";
import { openDevotional, type Devotional } from "@/lib/porch/devotionals";
import { useLite } from "@/lib/porch/lite";
import { act } from "@/ui/act";
import { CardShapes, Loaded, Said } from "@/ui/parts";
import { Sheet } from "@/ui/sheet";
import { useMe } from "@/screens/porch/porch-data";
import { keptDays, localDay, ownDevotionKey, useDevotion, useOwnDevotional, useShelf, type DayCopy } from "./read-data";
import { DevotionalForm, DevotionalPage, emptyDraft, longDay, shortDay } from "./devotion-form";
import { LookChoices, ReadingPage, shareWords, useSaid } from "./read-parts";

export function DevotionalScreen({ write }: { write: boolean }) {
  const me = useMe();
  const shelf = useShelf(me.id, me.seed);
  const source = shelf.data?.devotion.source ?? "";
  return (
    <div className="rd-column rd-devo-screen">
    <Loaded state={shelf} shapes={<CardShapes count={2} label="Opening today's devotional" />}>
      {(data) =>
        source === "own" || (write && data.admin) ? (
          <OwnDevotional write={write && data.admin} admin={data.admin} />
        ) : source === "none" || !source ? (
          <p className="rd-card rd-empty rd-column">Your church hasn&apos;t added a devotional yet.</p>
        ) : (
          <WebDevotional admin={data.admin} />
        )
      }
    </Loaded>
    </div>
  );
}

// ---------------- From a website ----------------

// "…walk in them. Ephesians 2:10 (KJV)" (the verse, then the reference) or "Isaiah 55:10 (NKJV): “For…”".
const REF = "((?:[1-3]\\s?)?[A-Z][A-Za-z]+\\.?(?:\\s(?:of\\s)?[A-Z][a-z]+)?\\s\\d{1,3}\\s?:\\s?\\d{1,3}(?:\\s?[-–,]\\s?\\d{1,3})*)\\s*(?:\\(?\\s*([A-Z]{2,6})\\s*\\)?)?";
const VERSE_THEN_REF = new RegExp(`^([\\s\\S]*?)[\\s—–-]*\\(?\\s*${REF}\\s*\\)?\\s*\\.?$`);
const REF_THEN_VERSE = new RegExp(`^\\(?\\s*${REF}\\s*\\)?\\s*[:—–-]\\s*([\\s\\S]{12,})$`);

/** The opening scripture (one of the first two paragraphs) becomes a scripture card. */
function withScriptureCard(html: string) {
  const paragraphs = [...html.matchAll(/<p(\s[^>]*)?>([\s\S]*?)<\/p>/g)].filter((m) => !/class="author"/.test(m[1] ?? "")).slice(0, 2);
  for (const match of paragraphs) {
    const inner = match[2].trim();
    if (inner.length > 700 || /<[a-z]/i.test(inner)) continue;
    const first = REF_THEN_VERSE.exec(inner);
    const last = VERSE_THEN_REF.exec(inner);
    const found = first ? { verse: first[3], ref: first[1], tr: first[2] } : last && last[1].trim().length >= 12 ? { verse: last[1], ref: last[2], tr: last[3] } : null;
    if (!found) continue;
    const verse = found.verse.trim().replace(/^(?:["“]|&quot;|&#8220;|&ldquo;)+|(?:["”]|&quot;|&#8221;|&rdquo;)+$/g, "");
    const reference = [found.ref.replace(/\s+/g, " ").toUpperCase(), found.tr].filter(Boolean).join(" · ");
    return html.replace(match[0], `<figure class="rd-scripture"><p>“${verse}”</p><figcaption>${reference}</figcaption></figure>`);
  }
  return html;
}
/** The day's picture comes out of the words, to show at the top (and softly behind the page). */
function splitPicture(html: string) {
  const tag = /<img class="devotion-picture" src="([^"]+)"[^>]*>/.exec(html);
  return { picture: tag?.[1] ?? "", body: tag ? html.replace(tag[0], "") : html };
}
const plainText = (html: string) => new DOMParser().parseFromString(html, "text/html").body.innerText.replace(/\n{3,}/g, "\n\n").trim();

type Tongue = "nyn" | "lug";
const TONGUE: Record<Tongue, string> = { nyn: "Runyankore", lug: "Luganda" };
type Copy = Extract<Awaited<ReturnType<typeof devotionRunyankore>>, { ok: true }>;

function WebDevotional({ admin }: { admin: boolean }) {
  const me = useMe();
  const today = useDevotion(me.id, me.seed, true);
  const [day, setDay] = useState("");
  const [tongue, setTongue] = useState<"en" | Tongue>("en");
  const [looks, setLooks] = useState(false);
  const said = useSaid();
  const lite = useLite();
  const days = useMemo(() => keptDays(), [today.data]);
  const shown: DayCopy | null = (day ? days.find((d) => d.day === day) : null) ?? today.data ?? days[0] ?? null;
  const isToday = !day || day === shown?.day;
  const { picture, body } = useMemo(() => splitPicture(shown?.html ?? ""), [shown?.html]);

  if (!shown) {
    return (
      <Loaded state={today} shapes={<CardShapes count={2} label="Opening today's devotional" />}>
        {() => <p className="rd-card rd-empty rd-column">Today&apos;s devotional isn&apos;t posted yet. It shows here as soon as it is.</p>}
      </Loaded>
    );
  }

  const page = (
    <article className="rd-devo-page">
      <div className="rd-devo-top">
        <p className="rd-devo-day">{longDay(shown.day)}</p>
        <span className="rd-spacer" />
        <button type="button" className="rd-icon rd-aa" aria-label="Text size and look" onClick={() => setLooks(true)}>
          Aa
        </button>
        <button
          type="button"
          className="rd-icon"
          aria-label="Share this devotional"
          onClick={() => void shareWords(`${plainText(body).slice(0, 3500)}\n\n${shown.link}`, "Today's devotional").then((how) => (how === "copied" ? said.show("Copied, ready to paste") : how === "failed" ? said.show("Couldn't share") : undefined))}
        >
          <Share2 size={20} />
        </button>
      </div>
      <div className="rd-tongues" role="group" aria-label="Language">
        {(["en", "nyn", "lug"] as const).map((t) => (
          <button key={t} type="button" className={`ui-chip${tongue === t ? " is-on" : ""}`} aria-pressed={tongue === t} onClick={() => setTongue(t)}>
            {t === "en" ? "English" : TONGUE[t]}
          </button>
        ))}
      </div>
      {tongue === "en" ? <div className="rd-devo-words" dangerouslySetInnerHTML={{ __html: withScriptureCard(body) }} /> : <Translation key={`${shown.link}:${tongue}`} link={shown.link} tongue={tongue} admin={admin} />}
      <Said text={said.text} />
      {today.problem && isToday ? <p className="rd-quiet">{navigator.onLine === false ? "No data: this is the copy kept on this phone." : today.problem}</p> : null}
      {days.length > 1 ? (
        <section className="rd-days" aria-label="Earlier days">
          <p className="rd-part">Earlier days</p>
          {days.map((d) => (
            <button key={d.day} type="button" className={`rd-day${d.day === shown.day ? " is-on" : ""}`} aria-pressed={d.day === shown.day} onClick={() => (setDay(d.day), setTongue("en"), window.scrollTo({ top: 0 }))}>
              {shortDay(d.day)}
            </button>
          ))}
        </section>
      ) : null}
    </article>
  );

  return (
    <ReadingPage className="rd-devotional">
      {picture && !lite ? (
        <>
          <div aria-hidden="true" className="rd-devo-backdrop" style={{ backgroundImage: `url("${picture}")` }} />
          <div className="rd-column rd-on-picture">
            <img className="rd-devo-hero" src={picture} alt="" />
            {page}
          </div>
        </>
      ) : (
        <div className="rd-column rd-page">{page}</div>
      )}
      <Sheet open={looks} onClose={() => setLooks(false)} title="Reading" tag="devotion:look" closeLabel="Done">
        <LookChoices />
      </Sheet>
    </ReadingPage>
  );
}

/** Runyankore or Luganda: the church's own copy, else machine translated; admins check, approve or write their own. */
function Translation({ link, tongue, admin }: { link: string; tongue: Tongue; admin: boolean }) {
  const me = useMe();
  const key = `read:tongue:${me.id}:${tongue}:${link}`;
  const copy = useData<Copy>(
    me.id ? key : null,
    async () => {
      const result = await devotionRunyankore({ data: { link, lang: tongue } });
      if (!result.ok) throw new Error(result.error);
      return result;
    },
    { fresh: 10 * 60_000, what: `the ${TONGUE[tongue]} copy` },
  );
  const box = useRef<HTMLDivElement>(null);
  const [writing, setWriting] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState({ text: "", bad: false });

  async function approve() {
    setBusy(true);
    const result = await act("read:approve-tongue", () => approveRunyankore({ data: { link, html: box.current?.innerHTML ?? "", lang: tongue } }), "Couldn't approve it. Check your data.");
    setBusy(false);
    if (!result.ok) return setNote({ text: result.error, bad: true });
    setNote({ text: "Approved: everyone can read it now.", bad: false });
    void refreshData(key);
  }
  async function saveOwn() {
    setBusy(true);
    const result = await act("read:own-tongue", () => addOwnDevotion({ data: { link, lang: tongue, text: draft } }), "Couldn't save it. Check your data.");
    setBusy(false);
    if (!result.ok) return setNote({ text: result.error, bad: true });
    setWriting(false);
    setDraft("");
    setNote({ text: "Saved: everyone can read it now.", bad: false });
    void refreshData(key);
  }

  return (
    <Loaded state={copy} shapes={<p className="rd-quiet" role="status">Getting the {TONGUE[tongue]} copy…</p>}>
      {(c) => (
        <>
          {c.source === "machine" ? <p className="rd-quiet">Machine translated (Sunbird AI). It may have mistakes; the English is the original.</p> : null}
          {c.source === "founder" ? <p className="rd-quiet">Translated by your church.</p> : null}
          {admin && (!c.html || c.source === "machine") ? (
            writing ? (
              <div className="rd-card rd-form">
                <p className="rd-quiet">Paste or type today&apos;s {TONGUE[tongue]}. Leave a blank line between paragraphs; a short line ending in “:” becomes a heading.</p>
                <textarea className="ui-field rd-area" value={draft} onChange={(e) => setDraft(e.target.value)} rows={12} placeholder={`Today's devotional in ${TONGUE[tongue]}…`} />
                <div className="rd-btns">
                  <button type="button" className="ui-btn" disabled={busy || !draft.trim()} onClick={() => void saveOwn()}>
                    {busy ? "Saving…" : "Save"}
                  </button>
                  <button type="button" className="ui-btn is-quiet" onClick={() => setWriting(false)}>
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button type="button" className="ui-btn is-quiet" onClick={() => setWriting(true)}>
                {c.html ? "✍ Replace with my own" : `✍ Add today's ${TONGUE[tongue]}`}
              </button>
            )
          ) : null}
          {c.review && admin ? (
            <div className="rd-card rd-check">
              <p>
                <b>Waiting for your check.</b> Only admins see this. Tap any line to correct it, then approve. Others read English until then.
              </p>
              <button type="button" className="ui-btn" disabled={busy} onClick={() => void approve()}>
                {busy ? "Approving…" : "✓ Approve"}
              </button>
            </div>
          ) : null}
          <Said text={note.text} bad={note.bad} />
          {c.review && admin ? (
            <div ref={box} className="rd-devo-words rd-editing" contentEditable suppressContentEditableWarning dangerouslySetInnerHTML={{ __html: c.html }} />
          ) : c.html ? (
            <div className="rd-devo-words" dangerouslySetInnerHTML={{ __html: withScriptureCard(c.html) }} />
          ) : (
            <p className="rd-quiet">No {TONGUE[tongue]} copy yet today.</p>
          )}
        </>
      )}
    </Loaded>
  );
}

// ---------------- The church's own ----------------

function OwnDevotional({ write, admin }: { write: boolean; admin: boolean }) {
  const me = useMe();
  const navigate = useNavigate();
  const today = useOwnDevotional(me.id, true);
  const [openId, setOpenId] = useState(0);
  const [editing, setEditing] = useState<ReturnType<typeof emptyDraft> | null>(null);
  const [looks, setLooks] = useState(false);
  const [note, setNote] = useState("");
  const other = useData<Devotional>(
    openId && me.id ? `read:devotional:${me.id}:${openId}` : null,
    async () => {
      const result = await openDevotional({ data: { id: openId, today: localDay() } });
      if (!result.ok) throw new Error(result.error);
      return result.devotional;
    },
    { fresh: 60_000, what: "this devotional" },
  );

  if (write || editing) {
    return (
      <div className="rd-column rd-page">
        <DevotionalForm
          initial={editing ?? emptyDraft(localDay())}
          onCancel={() => (setEditing(null), write ? void navigate({ to: "/read/devotional", replace: true }) : undefined)}
          onDone={(saved) => {
            setEditing(null);
            setNote(saved.day > localDay() ? `Saved. Members see it on ${longDay(saved.day)}.` : "Saved. Members see it now.");
            void refreshData(ownDevotionKey(me.id));
            void refreshData(`read:shelf:${me.id}`);
            if (write) void navigate({ to: "/read/devotional", replace: true });
          }}
        />
      </div>
    );
  }

  return (
    <ReadingPage className="rd-devotional">
      <div className="rd-column rd-page">
        <Loaded state={today} shapes={<CardShapes count={2} label="Opening today's devotional" />}>
          {(t) => {
            const shown = openId ? other.data : t.devotional;
            return (
              <>
                <div className="rd-devo-top">
                  {openId ? (
                    <button type="button" className="rd-link" onClick={() => setOpenId(0)}>
                      ← Today&apos;s
                    </button>
                  ) : null}
                  <span className="rd-spacer" />
                  <button type="button" className="rd-icon rd-aa" aria-label="Text size and look" onClick={() => setLooks(true)}>
                    Aa
                  </button>
                </div>
                <Said text={note} />
                {admin ? (
                  <div className="rd-btns">
                    <Link to="/read/devotional" search={{ write: 1 }} className="ui-btn">
                      Write devotional
                    </Link>
                    {shown ? (
                      <button type="button" className="ui-btn is-quiet" onClick={() => setEditing({ ...shown })}>
                        Edit this one
                      </button>
                    ) : null}
                    {t.waiting ? <span className="rd-quiet">{t.waiting} written ahead</span> : null}
                  </div>
                ) : null}
                {openId && !other.data ? (
                  <Loaded state={other} shapes={<CardShapes count={1} label="Opening the devotional" />}>
                    {() => null}
                  </Loaded>
                ) : shown ? (
                  <DevotionalPage devotional={shown} />
                ) : (
                  <p className="rd-card rd-empty">No devotional for today yet.</p>
                )}
                {t.previous.length ? (
                  <section className="rd-days" aria-label="Previous days">
                    <p className="rd-part">Previous days</p>
                    {t.previous.map((p) => (
                      <button key={p.id} type="button" className="rd-card rd-row" onClick={() => (setOpenId(p.id), window.scrollTo({ top: 0 }))}>
                        <span className="rd-words">
                          <small>{shortDay(p.day)}</small>
                          <b>{p.title}</b>
                        </span>
                        <ChevronRight size={18} aria-hidden="true" className="rd-quiet" />
                      </button>
                    ))}
                  </section>
                ) : null}
              </>
            );
          }}
        </Loaded>
      </div>
      <Sheet open={looks} onClose={() => setLooks(false)} title="Reading" tag="devotion:look" closeLabel="Done">
        <LookChoices />
      </Sheet>
    </ReadingPage>
  );
}
