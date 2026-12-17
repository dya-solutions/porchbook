// R4 (17 Dec 2026): one church book, written fresh (/read/book/<key>). By what the book holds:
// - a PDF: its pages scrolling down (pdf-reader.tsx);
// - a Word, EPUB or text file: one calm column with Contents (text-book.tsx);
// - pages written in Porchbook (up to 8): read one after another; admins write and edit them here.
// Everyone: text size and reading look, full screen, and ⬇ Download to read with no data.
// Admins: Replace file (a PDF's first page becomes the cover).

import { useEffect, useMemo, useState } from "react";
import { Download, Expand, Shrink } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { peek, refreshData, setData } from "@/lib/data/store";
import { readBookMeta } from "@/lib/porch/pdf-book";
import { saveReadDoc } from "@/lib/porch/read";
import { act } from "@/ui/act";
import { CardShapes, Loaded, Said } from "@/ui/parts";
import { Sheet } from "@/ui/sheet";
import { useMe } from "@/screens/porch/porch-data";
import { bookKey, shelfKey, useBook, type OpenBook } from "./read-data";
import { downloadBook, removeBook, sizeLabel, useKeptBook } from "./kept-books";
import { BOOK_FILES, bumpPdf, pdfVersion, uploadBookFile } from "./book-files";
import { CompressRefusal, LookChoices, ReadingPage, useFullReading, useSaid } from "./read-parts";
import { useWritingBars } from "./devotion-form";
import { PdfReader } from "./pdf-reader";
import { TextBook } from "./text-book";

const PAGE = 650;
const MOST_PAGES = 8;

export function BookScreen({ bookKey: key, edit }: { bookKey: string; edit: boolean }) {
  const me = useMe();
  const book = useBook(me.id, me.seed, key);
  return (
    <Loaded state={book} shapes={<CardShapes count={2} label="Opening the book" />}>
      {(doc) => (doc.ok ? <Book me={me.id} seed={me.seed} bookKey={key} doc={doc} edit={edit} /> : <p className="rd-card rd-empty rd-column">{doc.error}</p>)}
    </Loaded>
  );
}

type Opened = Extract<OpenBook, { ok: true }>;

function Book({ me, seed, bookKey: key, doc, edit }: { me: string; seed: ReturnType<typeof useMe>["seed"]; bookKey: string; doc: Opened; edit: boolean }) {
  const navigate = useNavigate();
  const [looks, setLooks] = useState(false);
  const [full, setFull] = useFullReading();
  const [busy, setBusy] = useState("");
  const [problem, setProblem] = useState({ text: "", tooBig: false });
  const said = useSaid();
  const kept = useKeptBook(me, key);
  const library = doc.library;
  const meta = useMemo(() => readBookMeta(doc.body ?? ""), [doc.body]);
  const written = !doc.hasPdf && !library && !doc.scan;
  const pages = useMemo(() => (doc.body ? doc.body.split("\f").slice(0, MOST_PAGES) : []).filter((p, i, all) => p.trim() || i < all.length - 1), [doc.body]);
  const writing = edit && doc.canEdit && written;

  async function keep() {
    setBusy("Downloading…");
    try {
      const bytes = await downloadBook(me, seed, key, doc.hasPdf);
      said.show(`Downloaded (${sizeLabel(bytes)}). It opens with no data now.`);
    } catch (error) {
      said.show(error instanceof Error && navigator.onLine !== false ? error.message : "Couldn't download it. Check your data and try again.");
    }
    setBusy("");
  }
  async function forget() {
    await removeBook(me, key);
    said.show("Removed from this phone.");
  }
  async function replace(file: File | undefined) {
    if (!file) return;
    setProblem({ text: "", tooBig: false });
    setBusy("Uploading… a long PDF takes a minute.");
    const result = await uploadBookFile(key, file);
    setBusy("");
    if (result) return setProblem({ text: result.error, tooBig: result.tooBig });
    bumpPdf(key);
    said.show("Replaced. Everyone reads the new file now.");
    void refreshData(bookKey(me, key));
    void refreshData(shelfKey(me));
  }

  return (
    <ReadingPage className={`rd-book-page${doc.hasPdf ? " is-pdf" : ""}`}>
      <div className="rd-bar rd-column" role="toolbar" aria-label={doc.title}>
        <h1 className="rd-book-title">{doc.title}</h1>
        <span className="rd-spacer" />
        {!doc.hasPdf ? (
          <button type="button" className="rd-icon rd-aa" aria-label="Text size and look" onClick={() => setLooks(true)}>
            Aa
          </button>
        ) : null}
        {kept === undefined ? null : kept ? (
          <button type="button" className="rd-chipbtn is-on" onClick={() => void forget()} aria-label={`Downloaded, ${sizeLabel(kept.bytes)}. Remove it from this phone`}>
            ✓ {sizeLabel(kept.bytes)}
          </button>
        ) : (
          <button type="button" className="rd-icon" onClick={() => void keep()} disabled={Boolean(busy)} aria-label="Download to read with no data">
            <Download size={20} />
          </button>
        )}
        <button type="button" className="rd-icon" aria-label={full ? "Leave full screen" : "Full screen"} aria-pressed={full} onClick={() => setFull(!full)}>
          {full ? <Shrink size={20} /> : <Expand size={20} />}
        </button>
      </div>
      {doc.canEdit ? (
        <div className="rd-column rd-admin-row">
          <label className="ui-btn is-quiet">
            {doc.hasPdf || library ? "Replace file" : "Upload a file"}
            <input
              type="file"
              className="sr-only"
              accept={BOOK_FILES}
              disabled={Boolean(busy)}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                void replace(file);
              }}
            />
          </label>
          {written && !writing ? (
            <button type="button" className="ui-btn is-quiet" onClick={() => void navigate({ to: "/read/book/$key", params: { key }, search: { edit: 1 }, replace: true })}>
              {pages.length ? "Edit the pages" : "Write pages"}
            </button>
          ) : null}
        </div>
      ) : null}
      {busy ? (
        <p className="rd-quiet rd-column" role="status">
          {busy}
        </p>
      ) : null}
      {problem.text ? <div className="rd-column">{problem.tooBig ? <CompressRefusal message={problem.text} /> : <Said text={problem.text} bad />}</div> : null}
      <Said text={said.text} />

      {doc.hasPdf ? (
        <PdfReader me={me} bookKey={key} version={pdfVersion(key)} title={doc.title} />
      ) : library ? (
        <div className="rd-column rd-page">
          <TextBook bookKey={key} title={doc.title} pages={library} meta={meta} />
        </div>
      ) : doc.scan ? (
        <p className="rd-card rd-empty rd-column">{doc.scan}</p>
      ) : writing ? (
        <WritePages me={me} seed={seed} bookKey={key} start={pages} onDone={() => void navigate({ to: "/read/book/$key", params: { key }, replace: true })} />
      ) : pages.length ? (
        <article className="rd-column rd-page rd-written">
          {pages.map((page, i) => (
            <section key={i} className="rd-written-page" aria-label={`Page ${i + 1}`}>
              {page
                .split(/\n+/)
                .filter((line) => line.trim())
                .map((line, j) => (
                  <p key={j}>{line}</p>
                ))}
              <p className="rd-page-no">{i + 1}</p>
            </section>
          ))}
        </article>
      ) : (
        <p className="rd-card rd-empty rd-column">This book has no pages yet.</p>
      )}
      <Sheet open={looks} onClose={() => setLooks(false)} title="Reading" tag="book:look" closeLabel="Done">
        <LookChoices />
      </Sheet>
    </ReadingPage>
  );
}

/** Admins write a book's pages: up to 8, each up to 650 letters. */
function WritePages({ me, seed, bookKey: key, start, onDone }: { me: string; seed: ReturnType<typeof useMe>["seed"]; bookKey: string; start: string[]; onDone: () => void }) {
  const [pages, setPages] = useState<string[]>(() => (start.length ? start : [""]));
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState({ text: "", bad: false });
  useWritingBars();
  useEffect(() => setNote({ text: "", bad: false }), [pages.length]);

  async function save() {
    setBusy(true);
    const body = pages.map((p) => p.slice(0, PAGE)).join("\f");
    const result = await act("read:write-pages", () => saveReadDoc({ data: { ...seed, key, body, link: "", title: "" } }), "That didn't save. Check the connection and try again.");
    setBusy(false);
    if (!result.ok) return setNote({ text: result.error, bad: true });
    const open = peek<OpenBook>(bookKey(me, key)).data;
    if (open?.ok) setData<OpenBook>(bookKey(me, key), () => ({ ...open, body }));
    void refreshData(shelfKey(me));
    onDone();
  }

  return (
    <div className="rd-column rd-page rd-write-pages">
      {pages.map((page, i) => (
        <label key={i} className="ui-label">
          Page {i + 1}
          <textarea
            className="ui-field rd-area"
            value={page}
            maxLength={PAGE}
            rows={9}
            onChange={(e) => setPages((all) => all.map((p, j) => (j === i ? e.target.value : p)))}
            placeholder={i === 0 ? "Write the first page…" : "Write this page…"}
          />
          <small className="rd-quiet">
            {page.length} / {PAGE}
          </small>
        </label>
      ))}
      <Said text={note.text} bad={note.bad} />
      <div className="rd-btns">
        {pages.length < MOST_PAGES ? (
          <button type="button" className="ui-btn is-quiet" onClick={() => setPages((all) => [...all, ""])}>
            Another page
          </button>
        ) : (
          <span className="rd-quiet">8 pages is the most.</span>
        )}
        <button type="button" className="ui-btn" disabled={busy} onClick={() => void save()}>
          {busy ? "Saving…" : "Save"}
        </button>
        <button type="button" className="ui-btn is-quiet" onClick={onDone}>
          Cancel
        </button>
      </div>
    </div>
  );
}
