// R4 (17 Dec 2026): Read, written fresh (design-reference/Read.dc.html): the Bible with "Continue
// reading", today's devotional, the church's books as a shelf of covers, and My notebook. One centred
// column on tablets and computers. Each opens its own page (/read/bible, /read/devotional,
// /read/book/…, /read/notebook), so the phone's Back always comes back here.
// Admins: "Manage books", "Write devotional"; their phone quietly makes covers for PDF books that
// have none (the PDF's first page).

import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { BookOpen, ChevronRight, FileText, NotebookPen, Sun } from "lucide-react";
import { after } from "@/lib/data/live";
import { refreshData } from "@/lib/data/store";
import { reportProblem } from "@/lib/data/problems";
import { BOOKS } from "@/lib/porch/bible-engine";
import type { ReadBook } from "@/lib/porch/read";
import { CardShapes, Loaded } from "@/ui/parts";
import { useMe } from "@/screens/porch/porch-data";
import { keptDays, shelfKey, useShelf, type Shelf } from "./read-data";
import { useBiblePlace } from "./read-store";

const COVERS = ["#24331A", "#2A2F3E", "#3A2A2A", "#33301A", "#1F3333"];
/** A book with no picture gets a plain cloth colour of its own. */
export function clothFor(key: string) {
  let sum = 0;
  for (const ch of key) sum = (sum + ch.charCodeAt(0)) % 997;
  return COVERS[sum % COVERS.length];
}

/** Today's devotional title and picture, from the copy kept on this phone. */
function useDevotionFace(source: string, ownTitle: string) {
  const [face, setFace] = useState({ title: "", picture: "" });
  useEffect(() => {
    if (source === "own") return setFace({ title: ownTitle, picture: "" });
    const today = keptDays()[0];
    if (!today?.html) return setFace({ title: "", picture: "" });
    const doc = new DOMParser().parseFromString(today.html, "text/html");
    const title = (doc.querySelector("h1, h2, .entry-title")?.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 90);
    const src = doc.querySelector("img[src]")?.getAttribute("src") ?? "";
    setFace({ title, picture: src.startsWith("/api/") || src.startsWith("https://") ? src : "" });
  }, [source, ownTitle]);
  return face;
}

export function ReadHome() {
  const me = useMe();
  const shelf = useShelf(me.id, me.seed);
  return (
    <div className="rd-home">
      <h1 className="rd-h1">Read</h1>
      <BibleCard />
      <Loaded state={shelf} shapes={<CardShapes count={2} label="Opening Read" />}>
        {(data) => <Church me={me.id} shelf={data} />}
      </Loaded>
      <p className="rd-sec">My notebook</p>
      <Link to="/read/notebook" className="rd-card rd-row">
        <span className="rd-tile is-second" aria-hidden="true">
          <NotebookPen size={22} />
        </span>
        <span className="rd-words">
          <b>My notebook</b>
          <small>Your sermon notes · works offline</small>
        </span>
        <ChevronRight size={18} aria-hidden="true" className="rd-quiet" />
      </Link>
    </div>
  );
}

function BibleCard() {
  const place = useBiblePlace();
  const name = place ? (BOOKS[place.book - 1]?.name ?? "John") : "";
  return (
    <>
      <p className="rd-sec">Bible</p>
      <Link to="/read/bible" className="rd-card rd-bible">
        <span className="rd-bible-label">
          <BookOpen size={20} aria-hidden="true" /> Holy Bible · KJV
        </span>
        <span className="rd-bible-where">{place ? `${name} ${place.chapter}` : "The Bible"}</span>
        <span className="rd-quiet">{place ? `Continue where you stopped · verse ${place.verse}` : "Open the Bible"}</span>
        <span className="ui-btn rd-bible-go">Continue reading</span>
      </Link>
    </>
  );
}

function Church({ me, shelf }: { me: string; shelf: Shelf }) {
  const { admin, books, devotion, needCovers } = shelf;
  const face = useDevotionFace(devotion.source, devotion.title);
  const hasDevotion = devotion.source !== "none" && devotion.source !== "";
  const today = useMemo(() => new Date().toLocaleDateString(undefined, { day: "numeric", month: "long" }), []);

  // Admins' phones make covers for PDF books that have none yet, a moment after Read opens.
  const missing = admin ? needCovers.join(",") : "";
  useEffect(() => {
    if (!missing) return;
    return after("read:covers", 1500, () => {
      void import("@/lib/porch/pdf-cover")
        .then((mod) => mod.fillMissingCovers(missing.split(",")))
        .then((made) => (made ? refreshData(shelfKey(me)) : undefined))
        .catch((error) => reportProblem("read:covers", error));
    });
  }, [missing, me]);

  return (
    <>
      <p className="rd-sec">Today&apos;s devotional</p>
      {hasDevotion ? (
        <Link to="/read/devotional" className="rd-card rd-row rd-today">
          <span className="rd-today-art" style={face.picture ? { backgroundImage: `url("${face.picture}")` } : undefined} aria-hidden="true">
            {face.picture ? null : <Sun size={26} />}
          </span>
          <span className="rd-words">
            <small className="rd-today-date">{today}</small>
            <b className="rd-clamp">{face.title || "Today's devotional"}</b>
            <small>Read today&apos;s · earlier days inside</small>
          </span>
          <ChevronRight size={18} aria-hidden="true" className="rd-quiet" />
        </Link>
      ) : admin ? (
        <Link to="/read/devotional" search={{ write: 1 }} className="rd-card rd-row rd-today">
          <span className="rd-today-art" aria-hidden="true">
            <Sun size={26} />
          </span>
          <span className="rd-words">
            <b>Write devotional</b>
            <small>Write today&apos;s, or ahead for later days. Or link a website in Manage → Settings → Devotional.</small>
          </span>
        </Link>
      ) : (
        <p className="rd-card rd-empty">Your church hasn&apos;t added a devotional yet.</p>
      )}
      {hasDevotion && admin && devotion.source === "own" ? (
        <Link to="/read/devotional" search={{ write: 1 }} className="ui-btn is-quiet rd-write-devo">
          Write devotional
        </Link>
      ) : null}

      <div className="rd-sec-row">
        <p className="rd-sec">Church books</p>
        {admin ? (
          <Link to="/read-books" className="ui-btn is-quiet rd-manage">
            Manage books
          </Link>
        ) : null}
      </div>
      {books.length ? (
        <div className="rd-shelf">
          {books.map((book) => (
            <ShelfBook key={book.key} book={book} />
          ))}
        </div>
      ) : admin ? (
        <div className="rd-card rd-empty">
          <p>No church books yet. Add a PDF or written pages for everyone to read.</p>
          <Link to="/read-books" className="ui-btn is-quiet">
            Add a book
          </Link>
        </div>
      ) : (
        <p className="rd-card rd-empty">Your church hasn&apos;t added books yet.</p>
      )}
    </>
  );
}

function ShelfBook({ book }: { book: ReadBook }) {
  return (
    <Link to="/read/book/$key" params={{ key: book.key }} className="rd-book">
      <span className={`rd-cover${book.cover ? " has-picture" : ""}`} style={book.cover ? { backgroundImage: `url("${book.cover}")` } : { background: clothFor(book.key) }}>
        {book.cover ? null : (
          <>
            <span className="rd-cover-title">{book.title}</span>
            {book.hasPdf ? <FileText size={20} aria-hidden="true" /> : <BookOpen size={20} aria-hidden="true" />}
          </>
        )}
      </span>
      <span className="rd-book-name">{book.title}</span>
      <span className="rd-book-kind">{book.hasPdf ? "PDF" : book.hasPages ? "Book" : "Not written yet"}</span>
    </Link>
  );
}
