import { placePart, takePart } from "@/lib/porch/place";
import { useBackLayer } from "@/lib/porch/back-stack";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { createFileRoute } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";
import { getBearerToken } from "@/lib/auth/client";
import { AppFrame } from "@/frame/app-frame";
import { fieldClass, primaryButtonClass } from "@/components/porch/bits";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { DevotionRead } from "@/components/porch/devotion-read";
import { type StudyPlace } from "@/components/porch/study-trio";
import { fetchDevotionPage, refreshDevotion, storedDevotion, keptDays, dayLabel } from "@/lib/porch/devotion-cache";
import { LibraryBook } from "@/components/porch/library-book";
import { PdfScroll } from "@/components/porch/pdf-scroll";
import { readBookMeta, readLibrary, type BookMeta, type LibraryPages } from "@/lib/porch/pdf-book";
import { loadReadDoc, loadReadShelf, saveReadDoc, type ReadBook } from "@/lib/porch/read";
import { BookDownload } from "@/components/porch/book-download";
import { keptDoc } from "@/lib/porch/offline-books";
import { PorchLoader } from "@/components/porch/porch-loader";
import { ReadHome } from "@/components/porch/read-home";

import { BibleView } from "@/components/porch/bible-view";
import { ReadingFullButton } from "@/components/porch/reading-full";
import { DevotionTools } from "@/components/porch/devotion-tools";
import { CompressLine, CompressRefusal } from "@/components/porch/compress-help";
import { OwnDevotional } from "@/components/porch/devotionals-view";
const BibleReader = lazy(() => import("@/components/porch/bible-reader").then((mod) => ({ default: mod.BibleReader })));
/** A /read?open=… request, kept while this visit to Read lasts (see the place where it's read). */
let askedThisVisit: string | null = null;

const NewNotebook = lazy(() => import("@/components/porch/notebook-view").then((mod) => ({ default: mod.Notebook })));
const ReportBook = lazy(() => import("@/components/porch/report-book").then((mod) => ({ default: mod.ReportBook })));

export const Route = createFileRoute("/read")({
  // Fetch the shelf pictures first so the shelf appears complete at once. Brand sweep (8 Dec 2026):
  // only while the old wood-and-leather look is on (it is off, decision 3), so they aren't downloaded.
  head: () => ({
    links: [],
  }),
  component: ReadPage,
});





function Opening({ label, onBack }: { label: string; onBack: () => void }) {
  return (
    <div className="pc-book fixed inset-0 z-[80] flex flex-col bg-[#f3e6c8] text-[#8a5a12]">
      <button type="button" className="flex min-h-12 items-center gap-1 px-3 text-base font-semibold" onClick={onBack}>
        <ChevronLeft className="size-5" aria-hidden="true" />
        Back to the library
      </button>
      <PorchLoader className="is-card" label={label.replace(/…$/, "")} />
    </div>
  );
}


const standingBooks: ReadBook[] = [
  { key: "bible", title: "Bible", link: "", hasPdf: false },
  { key: "devotion", title: "Devotional", link: "", hasPdf: false },
];

function ReadPage() {
  const { user } = useCurrentUserState();
  const [books, setBooks] = useState<ReadBook[]>(standingBooks);
  // The porch's devotional (Stage 4d): none, its own typed one, a website, or (Phaneroo) phaneroo.org.
  const [devotion, setDevotion] = useState<{ source: string; title: string }>(() => {
    try {
      return JSON.parse(localStorage.getItem("porch-devotion-source") || "null") ?? { source: "", title: "" };
    } catch {
      return { source: "", title: "" };
    }
  });
  const [founder, setFounder] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  // 10 Dec 2026 (UX rebuild): the old Bible reader stays for its dictionary and word study.
  const [study, setStudy] = useState(false);
  useBackLayer(study, () => setStudy(false), "read:study");
  // On a laptop the open book sits beside the shelf.
  useEffect(() => {
    document.body.classList.toggle("pc-reading", Boolean(open));
    return () => document.body.classList.remove("pc-reading");
  }, [open]);
  const [pdfVersion, setPdfVersion] = useState(0);
  const [pages, setPages] = useState<string[]>([""]);
  const [canEdit, setCanEdit] = useState(false);
  const [link, setLink] = useState("");
  const [changeLink, setChangeLink] = useState(false);
  const [noteId, setNoteId] = useState("");
  // Notes saved on the phone without data, waiting to upload.
  // An earlier devotional kept on the phone ("" = today's).
  const [pastDay, setPastDay] = useState("");
  const [noteBody, setNoteBody] = useState("");
  const [note, setNote] = useState("");
  /** 12 Dec 2026: a PDF refused for size: the message, with the compress button. */
  const [sizeHelp, setSizeHelp] = useState("");
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [sheets, setSheets] = useState<{ name: string; html: string }[] | null>(null);
  /** 12 Dec 2026: the church writes its own devotionals (one per day): OwnDevotional shows them. */
  const [ownDevo, setOwnDevo] = useState(false);
  const [devoWrite, setDevoWrite] = useState(false);
  const [bookPages, setBookPages] = useState<LibraryPages | null>(null);
  const [bookMeta, setBookMeta] = useState<BookMeta>({ author: "", summary: "", cover: "" });
  const [scan, setScan] = useState("");
  const seed = {
    displayName: user?.displayName ?? "",
    email: user?.primaryEmail ?? null,
    imageUrl: user?.profileImageUrl ?? null,
  };

  // Notes saved without data upload by themselves when it returns.
  // 12 Dec 2026: the new notebook syncs itself (notebook-store.ts); the old one's sync only while it's on.
  // 12 Dec 2026: fetch the notebook's screen now (while there's data), so it's kept on the phone and opens offline.
  useEffect(() => {
    void import("@/components/porch/notebook-view").catch(() => undefined);
  }, []);

  function reload() {
    return loadReadShelf({ data: seed }).then((result) => {
      setFounder(result.isFounder);
      setBooks(result.books);
      // 13 Dec 2026 (JT): books uploaded without a cover get one from their first page, made quietly on
      // an admin's phone (only the first page's part of the PDF is downloaded).
      if (result.needCovers?.length) {
        const later = window.requestIdleCallback ?? ((fn: () => void) => window.setTimeout(fn, 1500));
        later(() => {
          void import("@/lib/porch/pdf-cover")
            .then((mod) => mod.fillMissingCovers(result.needCovers))
            .then((made) => {
              if (made) void loadReadShelf({ data: seed }).then((again) => setBooks(again.books));
            })
            .catch(() => undefined);
        });
      }
      setDevotion(result.devotion);
      try {
        localStorage.setItem("porch-devotion-source", JSON.stringify(result.devotion));
      } catch {
        /* fine */
      }
      try {
        sessionStorage.setItem("porch-read-shelf", JSON.stringify(result.books));
        localStorage.setItem("porch-read-shelf", JSON.stringify(result.books)); // the shelf without data too
      } catch {
        /* the shelf still shows */
      }
    });
  }

  useEffect(() => {
    if (open !== "devotion" || !link) return;
    const kept = storedDevotion();
    if (kept && kept.link === link) {
      setSheets([{ name: "English", html: kept.html }]);
      return;
    }
    let cancel = false;
    fetchDevotionPage(link)
      .then((fresh) => {
        if (!cancel) setSheets(fresh ? [{ name: "English", html: fresh.html }] : null);
      })
      .catch(() => {
        if (!cancel) setSheets(null);
      });
    return () => {
      cancel = true;
    };
  }, [open, link]);

  useEffect(() => {
    if (!user?.id) return;
    let cancel = false;
    try {
      const saved = JSON.parse(sessionStorage.getItem("porch-read-shelf") || localStorage.getItem("porch-read-shelf") || "null") as ReadBook[] | null;
      if (!cancel && Array.isArray(saved) && saved.some((book) => book.key === "bible")) setBooks(saved);
    } catch {
      /* the standing books stay */
    }
    reload().catch(() => {
      if (!cancel) setNote("Couldn't open Read.");
    });
    return () => {
      cancel = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  // Back closes the open book (a note saves itself first, through its own back arrow).
  // Back, step by step: a note → the notebook's list → the shelf. (A note saves itself first,
  // through its own back arrow.) Switching between books keeps one step.
  // 16 Dec 2026 (the intermittent notebook check): My notebook keeps its own back step (Back closes it
  // and returns to the shelf), so Read doesn't add a second one for it. When the sign-in arrived at the
  // same moment the notebook opened, the two steps were saved in the wrong order, and the notebook's
  // first drawing closed Read's step with it: the shelf showed instead of the notebook.
  useBackLayer(Boolean(open) && open !== "notebook", () => setOpen(null), "read:book");
  // The link's request is done with once the person closes the book it opened.
  const opened = useRef(false);
  useEffect(() => {
    if (open) opened.current = true;
    else if (opened.current) askedThisVisit = null;
  }, [open]);
  // Refresh keeps your place: the open book or note comes back.
  const where = useRef({ open: null as string | null, noteId: "" });
  where.current = { open, noteId };
  useEffect(() => {
    const drop = placePart("read", () => (where.current.open ? { ...where.current } : null));
    const kept = takePart<{ open: string; noteId: string }>("read");
    // A link straight to today's devotional (the post box's slide): /read?open=devotion
    // or to My notebook (the old My Space page, 7 Dec 2026): /read?open=notebook
    const fromLink = new URLSearchParams(window.location.search).get("open");
    // 11 Dec 2026: any book too (Manage books → Write pages / Open the book): /read?open=<book>
    // 16 Dec 2026 (the intermittent notebook check): right after signing in, the frame can draw this
    // screen twice while the sign-in settles. The link's request is kept for this visit, so the second
    // drawing opens the same book instead of the shelf. It's forgotten once the book is closed or the
    // person leaves Read.
    if (fromLink) {
      askedThisVisit = fromLink;
      window.history.replaceState(null, "", window.location.pathname);
    }
    const asked = fromLink ?? askedThisVisit;
    if (asked) void openBook(asked);
    else if (kept?.open) void openBook(kept.open);
    return () => {
      drop();
      if (window.location.pathname !== "/read") askedThisVisit = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function openBook(key: string) {
    if (key === "bible") {
      setOpen("bible");
      setNote("");
      return;
    }
    if (key === "notebook") {
      setOpen("notebook");
      setNote("");
      // 12 Dec 2026: the new notebook keeps its notes on the phone and loads them itself.
      return;
    }
    // 12 Dec 2026: "Write devotional" (admins) opens the devotional straight at the form.
    if (key === "devotion-write") {
      setPastDay("");
      setDevoWrite(true);
      setOwnDevo(true);
      setNote("");
      setWaiting(false);
      setOpen("devotion");
      return;
    }
    if (key === "devotion") {
      setPastDay("");
      setDevoWrite(false);
      setOwnDevo(false);
      // 12 Dec 2026: a church that writes its own devotionals (or hasn't chosen one yet: admins see
      // "Write devotional" there) opens the dated devotionals (devotionals-view.tsx).
      if (devotion.source === "own" || devotion.source === "none") {
        setOwnDevo(true);
        setNote("");
        setWaiting(false);
        setOpen("devotion");
        return;
      }
      const kept = devotion.source === "phaneroo" || devotion.source === "link" ? storedDevotion() : null;
      if (kept) {
        // Instant: the copy kept on the phone. A quiet check follows.
        setLink(kept.link);
        setSheets([{ name: "English", html: kept.html }]);
        setChangeLink(false);
        setWaiting(false);
        setNote("");
        setOpen("devotion");
        void refreshDevotion(seed).then((fresh) => {
          if (fresh && (fresh.link !== kept.link || fresh.html !== kept.html)) {
            setLink(fresh.link);
            setSheets([{ name: "English", html: fresh.html }]);
          }
        });
        if (founder) {
          // The founder may need the edit controls, so still learn the saved link.
          void loadReadDoc({ data: { ...seed, key } }).then((result) => {
            if (result?.ok && result.link) setLink(result.link);
          });
        }
        return;
      }
    }
    setPages([""]);
    setCanEdit(false);
    setLink("");
    setBookPages(null);
    setBookMeta({ author: "", summary: "", cover: "" });
    setScan("");
    setWaiting(true);
    setOpen(key);
    setNote("");
    // A downloaded book opens from the phone when there's no data.
    const result = (await loadReadDoc({ data: { ...seed, key } }).catch(() => null)) ?? (key !== "devotion" ? await keptDoc(key) : null);
    setWaiting(false);
    if (!result?.ok) {
      setOpen(null);
      setNote(result?.error ?? (navigator.onLine === false ? "No data, and this book isn't downloaded." : "Couldn't open that book."));
      return;
    }
    if (key === "devotion") {
      if ("source" in result && result.source === "own") {
        // The porch's own devotionals (12 Dec 2026: dated, one per day).
        setOwnDevo(true);
        setLink("");
        return;
      }
      if (!result.link && !founder) {
        setOpen(null);
        setNote("The devotional is not ready.");
        return;
      }
      setLink(result.link);
      setChangeLink(false);
      return;
    }
    setBookPages(result.library);
    setBookMeta(readBookMeta(result.body ?? ""));
    setScan(result.scan ?? "");
    setPages(result.library ? [""] : result.body ? result.body.split("\f").slice(0, 8) : [""]);
    setCanEdit(result.canEdit);
  }

  async function save(markup = noteBody) {
    if (!open) return;
    setBusy(true);
    setNote("");
    const result = await saveReadDoc({
      data: {
        ...seed,
        key: open,
        body: pages.join("\f").slice(0, 5200),
        link,
        title: "",
      },
    });
    setBusy(false);
    setNote(result.ok ? "Saved." : result.error);
    if (result.ok && open === "devotion") setChangeLink(false);
    return result.ok;
  }

  /** Bible · Devotional · Notes strip: go straight to the other one (a note in progress is saved first). */
  async function switchTo(to: StudyPlace) {
    if (to === "bible") {
      setNote("");
      setOpen("bible");
      return;
    }
    if (to === "devotion") {
      await openBook("devotion");
      return;
    }
    await openBook("notebook");
  }




  async function uploadPdf(file: File | undefined) {
    if (!file || !open) return;
    const kind = file.name.split(".").pop()?.toLowerCase() ?? "";
    if (!["pdf", "txt", "text", "docx", "epub"].includes(kind)) {
      setNote("Use a PDF, Word, EPUB, or text file.");
      return;
    }
    // 12 Dec 2026: 25 MB a book file (8 MB before). A PDF refused for size gets the compress button.
    if (file.size > 25 * 1024 * 1024) {
      if (kind === "pdf") setSizeHelp("That file is too large: 25 MB at most.");
      else setNote("That file is too large: 25 MB at most.");
      return;
    }
    setSizeHelp("");
    setBusy(true);
    setNote("");
    // 12 Dec 2026: straight to storage, so files over 4.5 MB work online too.
    const { uploadDirect } = await import("@/lib/porch/direct-upload");
    const result = (await uploadDirect("/api/read-pdf", file, { key: open })) as { ok?: boolean; error?: string; body?: string; tooBig?: boolean };
    setBusy(false);
    if (!result?.ok && result?.tooBig && kind === "pdf") {
      setSizeHelp(result.error ?? "That file is too large: 25 MB at most.");
      return;
    }
    if (!result?.ok || typeof result.body !== "string") {
      setNote(result?.error ?? "Couldn't put that PDF in the book.");
      return;
    }
    const next = readLibrary(result.body);
    setBookPages(next);
    setBookMeta(readBookMeta(result.body));
    setScan("");
    setPdfVersion((value) => value + 1);
    setBooks((currentBooks) => currentBooks.map((book) => (book.key === open ? { ...book, hasPdf: kind === "pdf" } : book)));
    // 12 Dec 2026: the PDF's first page becomes the cover (unless an admin chose their own).
    if (kind === "pdf") void import("@/lib/porch/pdf-cover").then((mod) => mod.autoCover(open, file));
    setNote("");
  }



  const shelf = books.filter((book) => book.key !== "notebook" && book.title !== "Notebook");
  const kept = [
    shelf.find((book) => book.key === "bible") ?? standingBooks[0],
    { key: "notebook", title: "Notebook", link: "", hasPdf: false },
    shelf.find((book) => book.key === "devotion") ?? standingBooks[1],
  ];
  const library = shelf.filter((book) => book.key !== "bible" && book.key !== "devotion");
  const current = [...kept, ...library].find((book) => book.key === open);

  // Book covers: the founder picks a material photo for any book; everyone sees it.
  // Book titles move like the butterflies (kept under "title:<book>").
  // Book sizes are set by the founder and shared with everyone.

  return (
    <AppFrame>
      {/* Stage 4c: the Read screen in the new design. The wooden shelf only shows while an admin uses a shelf tool. */}
      {open === "bible" ? <BibleView onStudyTools={() => setStudy(true)} /> : null}
      {open === "bible" ? null : <ReadHome books={library} onOpen={(key) => void openBook(key)} devotion={devotion} admin={founder} seed={seed} />}
      {note && !open ? <p className="text-sm text-muted">{note}</p> : null}
      {sizeHelp
        ? createPortal(
            <div className="cph-float">
              <CompressRefusal message={sizeHelp} onClose={() => setSizeHelp("")} />
            </div>,
            document.body,
          )
        : null}
      {/* 11 Dec 2026: the old "Shelf tools" (covers, butterflies, rename, select, add) are gone from Read:
          admins add and change books on their own page, Manage books (/read-books). */}
      {open === "bible" && study ? createPortal(<Suspense fallback={<Opening label="Opening the Bible…" onBack={() => setStudy(false)} />}><BibleReader onBack={() => setStudy(false)} onSwitch={(to) => { setStudy(false); void switchTo(to); }} /></Suspense>, document.body) : null}
      {open && open !== "bible" ? <ReadingFullButton /> : null}
      {open === "devotion"
        ? createPortal(
            <div className="pc-book fixed inset-0 z-[80] flex flex-col bg-[#07140c]">
              <DevotionTools title={devotion.title} />
              {ownDevo ? <OwnDevotional startWriting={devoWrite} /> : null}
              {ownDevo ? null : <DevotionDays day={pastDay} onDay={setPastDay} />}
              {ownDevo ? null : founder && devotion.source !== "own" && (!link || changeLink) ? (
                <form
                  className="flex gap-2 px-3 py-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void save();
                  }}
                >
                  <input value={link} onChange={(event) => setLink(event.target.value)} placeholder="https://" className={fieldClass} />
                  <button type="submit" className={primaryButtonClass} disabled={busy}>
                    {busy ? "Saving…" : "Save"}
                  </button>
                </form>
              ) : null}
              {!ownDevo && founder && link && !changeLink ? (
                <button type="button" className="px-3 py-2 text-left text-sm font-semibold text-[var(--pb-main)]" onClick={() => setChangeLink(true)}>
                  Change the page
                </button>
              ) : null}
              {ownDevo ? null : pastDay ? (
                <DevotionRead key={pastDay} sheets={[{ name: "English", html: keptDays().find((d) => d.day === pastDay)?.html ?? "" }]} link={keptDays().find((d) => d.day === pastDay)?.link ?? ""} founder={false} seed={seed} />
              ) : sheets ? (
                <DevotionRead sheets={sheets} link={link} founder={founder} seed={seed} />
              ) : link ? (
                <iframe title="Devotional" src={`/api/browse?url=${encodeURIComponent(link)}${getBearerToken() ? `&t=${encodeURIComponent(getBearerToken() ?? "")}` : ""}`} className="min-h-0 w-full flex-1 border-0 bg-white" />
              ) : waiting || devotion.source === "own" ? (
                <PorchLoader className="is-card" label="Opening the devotional" />
              ) : (
                <p className="px-4 text-sm text-[#f6edd8]">Paste the page address, then save.</p>
              )}
              {note ? <p className="px-4 py-2 text-sm text-[#f6edd8]">{note}</p> : null}
            </div>,
            document.body,
          )
        : null}
      {open === "notebook" && user?.id
        ? createPortal(
            <Suspense fallback={<Opening label="Opening the notebook…" onBack={() => setOpen(null)} />}>
              <NewNotebook userId={user.id} onBack={() => setOpen(null)} />
            </Suspense>,
            document.body,
          )
        : null}
      {open && open !== "devotion" && open !== "bible" && open !== "notebook" && open !== "note" && current?.hasPdf ? (
        <PdfScroll
          title={current.title}
          bookKey={current.key}
          version={pdfVersion}
          onClose={() => {
            setOpen(null);
            setBookPages(null);
            setBookMeta({ author: "", summary: "", cover: "" });
            setScan("");
          }}
          onFile={canEdit ? (file) => void uploadPdf(file) : undefined}
          extra={<BookDownload bookKey={current.key} hasPdf seed={seed} />}
        />
      ) : null}
      {open && open !== "devotion" && open !== "bible" && open !== "notebook" && open !== "note" && current && !current.hasPdf && (bookPages || scan) ? (
        <LibraryBook
          key={`${current.key}:${scan}:${bookPages?.length ?? 0}`}
          title={current.title}
          pages={bookPages ?? []}
          meta={bookMeta}
          empty={scan}
          onClose={() => {
            setOpen(null);
            setBookPages(null);
            setBookMeta({ author: "", summary: "", cover: "" });
            setScan("");
          }}
          onFile={canEdit ? (file) => void uploadPdf(file) : undefined}
          extra={bookPages?.length ? <BookDownload bookKey={current.key} hasPdf={false} seed={seed} /> : undefined}
        />
      ) : null}
      {open && open !== "devotion" && open !== "bible" && open !== "notebook" && open !== "note" && current && !current.hasPdf && !bookPages && !scan ? (
        <Suspense fallback={null}>
        <ReportBook
          name={current.title}
          pages={pages}
          canEdit={canEdit}
          note={note}
          busy={busy}
          backLabel="Back to the library"
          onWrite={(index, value) => setPages((currentPages) => currentPages.map((page, i) => (i === index ? value : page)))}
          onAdd={() => setPages((currentPages) => (currentPages.length >= 8 ? currentPages : [...currentPages, ""]))}
          onSave={() => void save()}
          extra={
            canEdit ? (
              <>
              <label className="min-h-12 cursor-pointer font-semibold text-[var(--pb-main)]">
                {busy ? "Uploading…" : "Upload PDF"}
                <input
                  type="file"
                  accept=".pdf,.txt,.docx,.epub,application/pdf,text/plain"
                  className="sr-only"
                  disabled={busy}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    void uploadPdf(file);
                  }}
                />
              </label>
              <span className="block text-sm">
                <CompressLine />
              </span>
              </>
            ) : null
          }
          onClose={() => {
            setOpen(null);
            setPages([""]);
            setNote("");
          }}
        />
        </Suspense>
      ) : null}
    </AppFrame>
  );
}

/** The last 7 days' devotionals kept on this phone: Today · Thu 5 Nov · Wed 4 Nov … */
function DevotionDays({ day, onDay }: { day: string; onDay: (day: string) => void }) {
  const days = keptDays();
  if (days.length < 2) return null;
  const today = days[0]?.day;
  return (
    <div className="dev-days" role="tablist" aria-label="Devotionals on this phone">
      {days.map((d) => {
        const isToday = d.day === today;
        const on = isToday ? !day || day === today : day === d.day;
        return (
          <button key={d.day} type="button" role="tab" aria-selected={on} className={on ? "is-on" : ""} onClick={() => onDay(isToday ? "" : d.day)}>
            {isToday ? "Today" : dayLabel(d.day)}
          </button>
        );
      })}
    </div>
  );
}

