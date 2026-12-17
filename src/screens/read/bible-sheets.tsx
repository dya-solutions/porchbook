// R4 (17 Dec 2026): the Bible's panels and cards (bible.tsx): the book and chapter picker, text and
// look, saved verses, search, the dictionary, word study, "Discuss this chapter", the bar for picked
// verses and the word card.

import { useMemo, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { X } from "lucide-react";
import { useData } from "@/lib/data/use-data";
import { reportProblem } from "@/lib/data/problems";
import { BOOKS, bookByNumber, searchBible, type BiblePlace, type VerseHit } from "@/lib/porch/bible-engine";
import { inGroup, markVerse, parseReference, referencePreview, smartSearch, type Group, type SmartResult } from "@/lib/porch/bible-search";
import { dictionaryWord, searchDictionary, type DictEntry } from "@/lib/porch/bible-dictionary";
import { meaningsOf, normalizeStrong, occurrencesOf, searchOriginal, strongEntry, tagsForVerse, type StrongEntry, type TaggedWord } from "@/lib/porch/strongs";
import { groupsOnPassage } from "@/lib/porch/groups";
import { Sheet } from "@/ui/sheet";
import { Loaded } from "@/ui/parts";
import { HIGHLIGHTS, keepSearch, recentSearches, useStudyWords, type VerseMark } from "./read-store";
import { LookChoices, copyWords, shareWords } from "./read-parts";
import { bridge, fromBridge, type Module } from "./bible";
import { newLocalNote, putNote } from "./notebook-store";

const nameOf = (book: number) => BOOKS[book - 1]?.name ?? "";

/** A verse's words with their Hebrew or Greek numbers (KJV only); plain words for other Bibles. */
export async function verseWords(book: number, chapter: number, verse: number, text: string, kjv: boolean): Promise<TaggedWord[]> {
  const plain = () => text.split(/\s+/).filter((p) => /[A-Za-z]/.test(p)).map((p, index) => ({ index, word: p, ids: [] as string[] }));
  if (!kjv) return plain();
  try {
    const tagged = await tagsForVerse(book, chapter, verse, text);
    return tagged.length ? tagged : plain();
  } catch (error) {
    reportProblem("read:verse-words", error);
    return plain();
  }
}

// ---------------- Picked verses ----------------

export function VerseActions({
  reference,
  text,
  allSaved,
  onMark,
  onStudy,
  onVersions,
  onDone,
}: {
  reference: string;
  text: string;
  allSaved: boolean;
  onMark: (color: string | null, save?: boolean) => void;
  onStudy: () => void;
  onVersions: () => void;
  onDone: (said?: string) => void;
}) {
  return (
    <div className="rd-actions" role="toolbar" aria-label={`Picked: ${reference}`}>
      <p className="rd-actions-ref">{reference}</p>
      <div className="rd-colors">
        {HIGHLIGHTS.map((h) => (
          <button key={h.key} type="button" className={`rd-color hl-${h.key}`} aria-label={`Highlight ${h.name}`} onClick={() => onMark(h.key)} />
        ))}
        <button type="button" className="rd-color is-clear" aria-label="Remove highlight" onClick={() => onMark("")}>
          <X size={16} aria-hidden="true" />
        </button>
      </div>
      <div className="rd-acts">
        <button type="button" onClick={() => (onMark(null, !allSaved), onDone(allSaved ? "Removed from saved" : "Saved"))}>
          {allSaved ? "Unsave" : "Save"}
        </button>
        <button type="button" onClick={() => void copyWords(text).then((ok) => onDone(ok ? "Copied" : "Couldn't copy"))}>
          Copy
        </button>
        <button type="button" onClick={() => void shareWords(text, reference).then((how) => onDone(how === "copied" ? "Copied, ready to paste" : how === "failed" ? "Couldn't share" : undefined))}>
          Share
        </button>
        <button type="button" onClick={onStudy}>
          Word study
        </button>
        <button type="button" onClick={onVersions}>
          Other versions
        </button>
        <button type="button" onClick={() => onDone()}>
          Cancel
        </button>
      </div>
    </div>
  );
}

// ---------------- A tapped word ----------------

export function WordCard({ word, local, onClose, onStudy }: { word: TaggedWord; local: boolean; onClose: () => void; onStudy: () => void }) {
  const id = word.ids[0] ?? "";
  const entry = useData<StrongEntry | null>(id ? `read:strong:${id}` : null, () => strongEntry(id), { fresh: Number.MAX_SAFE_INTEGER, what: "this word" });
  const shown = entry.data ?? null;
  const { meanings, kjv } = shown ? meaningsOf(shown) : { meanings: [], kjv: [] };
  return (
    <div className="rd-wordcard" role="dialog" aria-label={`The word ${word.word}`}>
      <div className="rd-wordcard-head">
        <b>{word.word.replace(/[^A-Za-z'-]/g, "")}</b>
        <span aria-hidden="true">→</span>
        <span className="rd-orig">{shown?.original ?? (id && entry.status === "loading" ? "…" : "—")}</span>
        <button type="button" className="ui-iconbtn" aria-label="Close" onClick={onClose}>
          <X size={18} />
        </button>
      </div>
      {shown ? (
        <>
          <p className="rd-quiet">
            {[shown.transliteration, shown.pronunciation ? `said ${shown.pronunciation}` : ""].filter(Boolean).join(" · ")} · <b>{shown.id}</b>
          </p>
          {meanings.length ? (
            <ol className="rd-meanings">
              {meanings.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ol>
          ) : (
            <p>{shown.definition}</p>
          )}
          {kjv.length ? <p className="rd-quiet">In the KJV: {kjv.join(", ")}</p> : null}
        </>
      ) : id && entry.status === "loading" ? null : (
        <p className="rd-quiet">{local ? "No Hebrew or Greek word is linked to this one." : "Hebrew and Greek words are linked in the KJV. Switch to the KJV to study this word."}</p>
      )}
      <button type="button" className="ui-btn is-quiet" onClick={onStudy}>
        Study this word →
      </button>
    </div>
  );
}

// ---------------- The book and chapter picker ----------------

export function BooksSheet({ open, place, onClose, onGo }: { open: boolean; place: BiblePlace; onClose: () => void; onGo: (book: number, chapter: number) => void }) {
  const [book, setBook] = useState(0);
  const close = () => (setBook(0), onClose());
  return (
    <Sheet open={open} onClose={close} title={book ? nameOf(book) : "Choose a book"} tag="bible:books" closeLabel={book ? "Books" : "Cancel"}>
      {book ? (
        <>
          <button type="button" className="rd-link" onClick={() => setBook(0)}>
            ← All books
          </button>
          <div className="rd-chapters">
            {Array.from({ length: BOOKS[book - 1].chapters }, (_, i) => (
              <button key={i} type="button" className={book === place.book && i + 1 === place.chapter ? "is-on" : ""} onClick={() => (setBook(0), onGo(book, i + 1))}>
                {i + 1}
              </button>
            ))}
          </div>
        </>
      ) : (
        (["old", "new"] as const).map((part) => (
          <div key={part}>
            <p className="rd-part">{part === "old" ? "Old Testament" : "New Testament"}</p>
            <div className="rd-books">
              {BOOKS.filter((b) => b.testament === part).map((b) => (
                <button key={b.number} type="button" className={b.number === place.book ? "is-on" : ""} onClick={() => (b.chapters === 1 ? onGo(b.number, 1) : setBook(b.number))}>
                  {b.name}
                </button>
              ))}
            </div>
          </div>
        ))
      )}
    </Sheet>
  );
}

// ---------------- Text, look, word study, translation ----------------

export function TextSheet({ open, onClose, modules, translation, onTranslation }: { open: boolean; onClose: () => void; modules: Module[]; translation: string; onTranslation: (t: string) => void }) {
  const [study, setStudy] = useStudyWords();
  return (
    <Sheet open={open} onClose={onClose} title="Reading" tag="bible:text" closeLabel="Done">
      <LookChoices />
      <p className="rd-part">Word study</p>
      <label className="rd-switch">
        <input type="checkbox" checked={study} onChange={(e) => setStudy(e.target.checked)} />
        <span>Tap a word to see its Hebrew or Greek (tap the verse number to pick a verse)</span>
      </label>
      {modules.length ? (
        <>
          <p className="rd-part">Translation</p>
          <div className="rd-books">
            {[{ file: "", title: "King James Version" }, ...modules].map((m) => {
              const key = m.file ? `module:${m.file}` : "kjv";
              return (
                <button key={key} type="button" className={translation === key ? "is-on" : ""} onClick={() => (onTranslation(key), onClose())}>
                  {m.title}
                </button>
              );
            })}
          </div>
        </>
      ) : null}
    </Sheet>
  );
}

// ---------------- Saved and highlighted verses ----------------

export function SavedSheet({ open, marks, onClose, onGo }: { open: boolean; marks: VerseMark[]; onClose: () => void; onGo: (book: number, chapter: number, verse: number) => void }) {
  const list = [...marks].sort((a, b) => b.at.localeCompare(a.at));
  return (
    <Sheet open={open} onClose={onClose} title="Saved verses" tag="bible:saved" closeLabel="Done">
      {list.length === 0 ? (
        <p className="rd-quiet">Nothing saved yet. Tap a verse number, then Save or a colour.</p>
      ) : (
        <div className="rd-hits">
          {list.map((m) => {
            const [b, c, v] = m.key.split(":").map(Number);
            return (
              <button key={m.key} type="button" className={m.color ? `hl-${m.color}` : ""} onClick={() => onGo(b, c, v)}>
                <strong>
                  {nameOf(b)} {c}:{v}
                </strong>
                <span>{m.text}</span>
              </button>
            );
          })}
        </div>
      )}
    </Sheet>
  );
}

// ---------------- Search ----------------

export type Study = { reference: string; word: TaggedWord; words: TaggedWord[]; id: string };

const GROUPS: { key: Group; label: string }[] = [
  { key: "all", label: "All" },
  { key: "old", label: "Old" },
  { key: "new", label: "New" },
  { key: "gospels", label: "Gospels" },
  { key: "psalms", label: "Psalms" },
  { key: "book", label: "" },
];

export function SearchSheet({
  open,
  onClose,
  place,
  moduleFile,
  onGo,
  onStudy,
}: {
  open: boolean;
  onClose: () => void;
  place: BiblePlace;
  moduleFile: string;
  onGo: (book: number, chapter: number, verse: number) => void;
  onStudy: (study: Study) => void;
}) {
  const [query, setQuery] = useState("");
  const [recent, setRecent] = useState<string[]>([]);
  const [smart, setSmart] = useState<SmartResult | null>(null);
  const [hits, setHits] = useState<VerseHit[] | null>(null);
  const [group, setGroup] = useState<Group>("all");
  const [shown, setShown] = useState(60);
  const [note, setNote] = useState("");
  const ref = parseReference(query);
  const preview = ref && !moduleFile ? referencePreview("kjv", ref) : "";

  async function search(event: FormEvent | null, said?: string) {
    event?.preventDefault();
    const term = (said ?? query).trim();
    if (said !== undefined) setQuery(said);
    setNote("");
    const place2 = parseReference(term);
    if (place2) {
      setRecent(keepSearch(term));
      return onGo(place2.book.number, place2.chapter, place2.verse ?? 1);
    }
    const strong = normalizeStrong(term);
    if (strong) return onStudy({ reference: "", word: { index: -1, word: strong, ids: [strong] }, words: [], id: strong });
    if (term.length < 2) return setNote("Write a word or a few words.");
    if (/[^\u0000-\u007F]/.test(term)) {
      const found = await searchOriginal(term).catch((error) => (reportProblem("read:search-original", error), [] as StrongEntry[]));
      if (found[0]) return onStudy({ reference: "", word: { index: -1, word: found[0].transliteration || found[0].original, ids: [found[0].id] }, words: [], id: found[0].id });
    }
    setRecent(keepSearch(term));
    setGroup("all");
    setShown(60);
    if (moduleFile) {
      const result = fromBridge<{ hits?: { number: number; chapter: number; verse: number; text: string }[] }>(bridge()?.bibleSearch?.(moduleFile, term));
      setSmart(null);
      return setHits((result?.hits ?? []).map((h) => ({ book: h.number, chapter: h.chapter, verse: h.verse, text: h.text })));
    }
    const found = smartSearch("kjv", term, place.book);
    setSmart(found);
    setHits(found ? found.hits : searchBible("kjv", term));
  }

  const list = (hits ?? []).filter((h) => !smart || inGroup(group, h.book, place.book));
  return (
    <Sheet open={open} onClose={onClose} title="Search the Bible" tag="bible:search">
      <form className="rd-search" onSubmit={(e) => void search(e)} role="search">
        <input
          className="ui-field"
          type="search"
          value={query}
          onFocus={() => setRecent(recentSearches())}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Words, John 3:16, or G26"
          aria-label="Search the Bible"
          enterKeyHint="search"
        />
        <button type="submit" className="ui-btn">
          Search
        </button>
      </form>
      {ref ? (
        <button type="button" className="rd-go" onClick={() => onGo(ref.book.number, ref.chapter, ref.verse ?? 1)}>
          Go to {ref.label}
          {preview ? <small>{preview}</small> : null}
        </button>
      ) : null}
      {!hits && recent.length ? (
        <div className="rd-recent" aria-label="Recent searches">
          {recent.map((q) => (
            <button key={q} type="button" className="ui-chip" onClick={() => void search(null, q)}>
              {q}
            </button>
          ))}
        </div>
      ) : null}
      {note ? <p className="rd-quiet">{note}</p> : null}
      {smart?.counts.all ? (
        <div className="rd-groups" role="group" aria-label="Show verses from">
          {GROUPS.map(({ key, label }) =>
            key === "all" || smart.counts[key] ? (
              <button key={key} type="button" className={`ui-chip${group === key ? " is-on" : ""}`} aria-pressed={group === key} onClick={() => setGroup(key)}>
                {key === "book" ? nameOf(place.book) : label} {smart.counts[key]}
              </button>
            ) : null,
          )}
        </div>
      ) : null}
      {smart?.fixed.length ? <p className="rd-quiet">Searching for {smart.fixed.map(([typed, used]) => `“${used}” (you typed “${typed}”)`).join(", ")}</p> : null}
      {smart?.missing.length ? <p className="rd-quiet">Not in this Bible: {smart.missing.join(", ")}. Showing the other words.</p> : null}
      {smart?.also.length ? <p className="rd-quiet">Also finding: {smart.also.join(", ")}</p> : null}
      {hits && !list.length ? <p className="rd-quiet">No verses have those words. Try other words, or fewer.</p> : null}
      <div className="rd-hits">
        {list.slice(0, shown).map((h) => (
          <button key={`${h.book}:${h.chapter}:${h.verse}`} type="button" onClick={() => onGo(h.book, h.chapter, h.verse)}>
            <strong>
              {nameOf(h.book)} {h.chapter}:{h.verse}
            </strong>
            <span>{smart ? markVerse(h.text, smart.marks).map((piece, i) => (piece.hit ? <mark key={i}>{piece.text}</mark> : <span key={i}>{piece.text}</span>)) : h.text}</span>
          </button>
        ))}
      </div>
      {list.length > shown ? (
        <button type="button" className="ui-btn is-quiet" onClick={() => setShown((n) => n + 60)}>
          Show more ({list.length - shown} left)
        </button>
      ) : null}
    </Sheet>
  );
}

// ---------------- The dictionary ----------------

export function DictionarySheet({ open, start, onClose }: { open: boolean; start: string; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [entry, setEntry] = useState<DictEntry | null>(null);
  const [seen, setSeen] = useState("");
  if (open && start !== seen) {
    setSeen(start);
    const found = start ? dictionaryWord(start) : null;
    setEntry(found);
    setQuery(found?.word ?? start.replace(/[^A-Za-z]/g, ""));
  }
  const hits = useMemo(() => searchDictionary(query), [query]);
  return (
    <Sheet open={open} onClose={onClose} title="Bible dictionary" tag="bible:dictionary">
      <input className="ui-field" type="search" value={query} onChange={(e) => (setQuery(e.target.value), setEntry(null))} placeholder="faith, love, grace" aria-label="Look up a word" />
      {entry ? (
        <article className="rd-entry">
          <h3>{entry.word}</h3>
          {entry.pronunciation ? <p className="rd-quiet">{entry.pronunciation}</p> : null}
          <p>{entry.definition}</p>
          {entry.references.length ? <p className="rd-quiet">{entry.references.join(" · ")}</p> : null}
          {entry.related.length ? (
            <div className="rd-recent">
              {entry.related.map((w) => {
                const next = dictionaryWord(w);
                return next ? (
                  <button key={w} type="button" className="ui-chip" onClick={() => (setEntry(next), setQuery(next.word))}>
                    {w}
                  </button>
                ) : null;
              })}
            </div>
          ) : null}
        </article>
      ) : query ? (
        <div className="rd-hits">
          {hits.length === 0 ? <p className="rd-quiet">That word isn&apos;t in the dictionary yet.</p> : null}
          {hits.map((item) => (
            <button key={item.word} type="button" onClick={() => setEntry(item)}>
              <strong>{item.word}</strong>
              <span>{item.definition}</span>
            </button>
          ))}
        </div>
      ) : (
        <p className="rd-quiet">Write a word to look it up.</p>
      )}
    </Sheet>
  );
}

// ---------------- Word study ----------------

export function StudySheet({
  open,
  study,
  me,
  onClose,
  onStudy,
  onGo,
  onDictionary,
  onSaid,
}: {
  open: boolean;
  study: Study | null;
  me: string;
  onClose: () => void;
  onStudy: (study: Study) => void;
  onGo: (book: number, chapter: number, verse: number) => void;
  onDictionary: (word: string) => void;
  onSaid: (words: string) => void;
}) {
  const [find, setFind] = useState("");
  const id = study?.id ?? "";
  const found = useData<{ entry: StrongEntry | null; places: string[] }>(
    open && id ? `read:study:${id}` : null,
    async () => {
      const [entry, places] = await Promise.all([strongEntry(id), occurrencesOf(id)]);
      return { entry, places };
    },
    { fresh: Number.MAX_SAFE_INTEGER, what: "this word study" },
  );
  if (!study) return null;
  const english = study.word.word.replace(/[^A-Za-z'-]/g, "");
  const language = id.startsWith("H") ? "Hebrew" : "Greek";

  async function lookUp(event: FormEvent) {
    event.preventDefault();
    const term = find.trim();
    const strong = normalizeStrong(term);
    if (strong) return onStudy({ ...study!, word: { index: -1, word: strong, ids: [strong] }, id: strong });
    const hit = (await searchOriginal(term).catch((error) => (reportProblem("read:study-find", error), [] as StrongEntry[])))[0];
    if (hit) onStudy({ ...study!, word: { index: -1, word: hit.transliteration || hit.original, ids: [hit.id] }, id: hit.id });
    else onSaid("No Hebrew or Greek word matches that.");
  }

  function keepInNotebook(entry: StrongEntry) {
    const note = newLocalNote(me);
    const body = [`{{L:h}}${english || entry.transliteration} · ${entry.original} (${entry.id})`, entry.transliteration ? `${entry.transliteration}${entry.pronunciation ? `, said ${entry.pronunciation}` : ""}` : "", entry.definition, study!.reference ? `From ${study!.reference} (KJV)` : ""]
      .filter(Boolean)
      .join("\n");
    const ok = putNote(me, { id: note.id, title: `Word study: ${english || entry.id}`.slice(0, 60), body });
    onSaid(ok ? "Added to My notebook" : "This phone's storage is full: it couldn't be added.");
  }

  return (
    <Sheet open={open} onClose={onClose} title="Word study" tag="bible:study">
      <form className="rd-search" onSubmit={(e) => void lookUp(e)}>
        <input className="ui-field" value={find} onChange={(e) => setFind(e.target.value)} placeholder="G25 or agapao" aria-label="Find a Hebrew or Greek word" />
        <button type="submit" className="ui-btn is-quiet">
          Find
        </button>
      </form>
      {study.reference ? <p className="rd-quiet">{study.reference}</p> : null}
      {study.words.length ? (
        <div className="rd-recent" aria-label="Words in this verse">
          {study.words.map((w) => (
            <button key={w.index} type="button" className={`ui-chip${w.index === study.word.index ? " is-on" : ""}`} aria-pressed={w.index === study.word.index} onClick={() => onStudy({ ...study, word: w, id: w.ids[0] ?? "" })}>
              {w.word.replace(/[^A-Za-z'-]/g, "")}
            </button>
          ))}
        </div>
      ) : null}
      <h3 className="rd-study-word">{english || "Word"}</h3>
      {!id ? (
        <p className="rd-quiet">No Hebrew or Greek word is linked to this one. Tap another word above.</p>
      ) : (
        <Loaded state={found} shapes={<p className="rd-quiet">Opening the study…</p>}>
          {({ entry, places }) =>
            entry ? (
              <div className="rd-entry">
                {entry.original ? (
                  <p className="rd-orig-big" lang={entry.id.startsWith("H") ? "he" : "grc"}>
                    {entry.original}
                  </p>
                ) : null}
                <p className="rd-quiet">
                  {entry.transliteration} · <b>{entry.id}</b>
                  {entry.pronunciation ? ` · said ${entry.pronunciation}` : ""}
                </p>
                {study.word.ids
                  .filter((other) => other !== entry.id)
                  .map((other) => (
                    <button key={other} type="button" className="rd-link" onClick={() => onStudy({ ...study, id: other })}>
                      Also {other}
                    </button>
                  ))}
                <p>{entry.definition || "This entry has no definition."}</p>
                {entry.grammar ? <p className="rd-quiet">Grammar · {entry.grammar}</p> : null}
                {entry.origin ? <p className="rd-quiet">Origin · {entry.origin}</p> : null}
                <div className="rd-recent">
                  <button type="button" className="ui-chip" onClick={() => onDictionary(english)}>
                    Open dictionary
                  </button>
                  <button type="button" className="ui-chip" onClick={() => keepInNotebook(entry)}>
                    Add to my notebook
                  </button>
                </div>
                {places.length ? (
                  <>
                    <p className="rd-part">
                      Where else this {language} word is used · {places.length}
                    </p>
                    <div className="rd-places">
                      {places.slice(0, 120).map((p) => {
                        const [b, c, v] = p.split(":").map(Number);
                        return (
                          <button key={p} type="button" className="rd-link" onClick={() => onGo(b, c, v)}>
                            {bookByNumber(b).name} {c}:{v}
                          </button>
                        );
                      })}
                    </div>
                  </>
                ) : null}
                <p className="rd-quiet rd-small">The original shown is the {language} dictionary form (Strong-Lite), not a spelling of this verse.</p>
              </div>
            ) : (
              <p className="rd-quiet">Original-language information isn&apos;t available for this word.</p>
            )
          }
        </Loaded>
      )}
    </Sheet>
  );
}

// ---------------- Discuss this chapter ----------------

type Talk = { id: number; name: string; members: number; posts: number }[];
export function TalkSheet({ open, me, chapter, onClose }: { open: boolean; me: string; chapter: string; onClose: () => void }) {
  const talk = useData<Talk>(open && me ? `read:talk:${me}:${chapter}` : null, async () => (await groupsOnPassage({ data: { scripture: chapter } })).groups, { fresh: 60_000, what: "the groups on this chapter" });
  return (
    <Sheet open={open} onClose={onClose} title={`Discuss ${chapter}`} tag="bible:talk">
      <Loaded state={talk} shapes={<p className="rd-quiet">Looking for groups…</p>}>
        {(groups) =>
          groups.length === 0 ? (
            <p className="rd-quiet">No public group in your church is on this chapter yet.</p>
          ) : (
            <div className="rd-hits">
              {groups.map((g) => (
                <Link key={g.id} to="/groups/$groupId" params={{ groupId: String(g.id) }}>
                  <strong>{g.name}</strong>
                  <span>
                    {g.members} members · {g.posts} discussions
                  </span>
                </Link>
              ))}
            </div>
          )
        }
      </Loaded>
    </Sheet>
  );
}
