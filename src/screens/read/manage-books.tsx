// R4 (17 Dec 2026): Manage books, written fresh (Read → Church books → Manage books; Manage → Tour).
// One plain page for a church's admins: add a book (title, an optional cover photo), upload its file
// (PDF, Word, EPUB or text, up to 25 MB; a PDF's first page becomes its cover) or write its pages,
// rename it, change or remove its cover, put the books in order, and remove one. Members see the
// shelf of covers on Read, never this page.

import { useRef, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { peek, refreshData, setData } from "@/lib/data/store";
import { addReadBook, dropReadBooks, renameReadBook, setReadCover, setReadOrder, type ReadBook } from "@/lib/porch/read";
import { act } from "@/ui/act";
import { CardShapes, Loaded, Said } from "@/ui/parts";
import { useMe } from "@/screens/porch/porch-data";
import { shelfKey, useShelf, type Shelf } from "./read-data";
import { BOOK_FILES, bumpPdf, coverPicture, uploadBookFile } from "./book-files";
import { CompressLine, CompressRefusal } from "./read-parts";
import { clothFor } from "./read-home";

const kindOf = (book: ReadBook) => (book.hasPdf ? "PDF" : book.hasPages ? "Written pages" : "Empty: upload a file or write pages");

export function ManageBooks() {
  const me = useMe();
  const shelf = useShelf(me.id, me.seed);
  return (
    <div className="rd-manage rd-column">
      <h1 className="rd-h1">Manage books</h1>
      <Loaded state={shelf} shapes={<CardShapes count={3} label="Opening the books" />}>
        {(data) =>
          data.admin ? (
            <Books me={me.id} seed={me.seed} shelf={data} />
          ) : (
            <div className="rd-card rd-empty">
              <p>Only your church&apos;s admins can add or change books.</p>
              <Link to="/read" className="ui-btn is-quiet">
                Back to Read
              </Link>
            </div>
          )
        }
      </Loaded>
    </div>
  );
}

function Books({ me, seed, shelf }: { me: string; seed: ReturnType<typeof useMe>["seed"]; shelf: Shelf }) {
  const books = shelf.books;
  const [title, setTitle] = useState("");
  const [cover, setCover] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState({ text: "", bad: false });
  const [fresh, setFresh] = useState("");
  const coverInput = useRef<HTMLInputElement>(null);
  const again = () => refreshData(shelfKey(me));

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!title.trim() || busy) return;
    setBusy(true);
    setNote({ text: "", bad: false });
    const made = await act("read:add-book", () => addReadBook({ data: { ...seed, title } }), "That didn't go through. Try again.");
    if (!made.ok) {
      setBusy(false);
      return setNote({ text: made.error, bad: true });
    }
    let said = "Added. Now upload its file or write its pages.";
    if (cover && made.key) {
      try {
        const picture = await coverPicture(cover);
        const put = await act("read:add-cover", () => setReadCover({ data: { key: made.key, picture } }), "The book was added, but its cover didn't go on. Try Add a cover.");
        if (!put.ok) said = put.error;
      } catch (error) {
        said = error instanceof Error ? `The book was added. ${error.message}` : "The book was added, but its cover didn't go on.";
      }
    }
    setTitle("");
    setCover(null);
    if (coverInput.current) coverInput.current.value = "";
    setFresh(made.key ?? "");
    await again();
    setBusy(false);
    setNote({ text: said, bad: false });
  }

  async function move(key: string, by: number) {
    const at = books.findIndex((b) => b.key === key);
    const to = at + by;
    if (busy || at < 0 || to < 0 || to >= books.length) return;
    const next = [...books];
    const [moved] = next.splice(at, 1);
    next.splice(to, 0, moved);
    if (peek<Shelf>(shelfKey(me)).data) setData<Shelf>(shelfKey(me), (old) => ({ ...old!, books: next }));
    setBusy(true);
    const result = await act("read:order-books", () => setReadOrder({ data: { keys: next.map((b) => b.key) } }), "That didn't go through. Try again.");
    setBusy(false);
    if (!result.ok) {
      setNote({ text: result.error, bad: true });
      void again();
    }
  }

  return (
    <>
      <p className="rd-quiet">The books your members see under Read → Church books, in this order.</p>
      <form className="rd-card rd-form rd-add-book" onSubmit={(e) => void add(e)}>
        <h2 className="rd-h2">Add a book</h2>
        <label className="ui-label">
          Book title
          <input className="ui-field" value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} placeholder="For example: Foundations of Faith" />
        </label>
        <div className="ui-label">
          Cover picture (optional)
          <label className="ui-btn is-quiet rd-pick">
            {cover ? "Choose another picture" : "Choose a picture"}
            <input ref={coverInput} className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setCover(e.target.files?.[0] ?? null)} />
          </label>
          {cover ? <small className="rd-quiet">{cover.name}</small> : null}
        </div>
        <p className="rd-quiet">After adding it, upload the book (PDF, Word, EPUB or text, up to 25 MB), or write its pages in Porchbook. A PDF&apos;s first page becomes its cover unless you chose one.</p>
        <CompressLine />
        <button type="submit" className="ui-btn" disabled={busy || !title.trim()}>
          {busy ? "Adding…" : "Add book"}
        </button>
      </form>
      <Said text={note.text} bad={note.bad} />
      <h2 className="rd-sec">Your church&apos;s books ({books.length})</h2>
      {books.length ? (
        <ul className="rd-book-list">
          {books.map((book, i) => (
            <BookRow key={book.key} book={book} seed={seed} first={i === 0} last={i === books.length - 1} fresh={book.key === fresh} busy={busy} onMove={(by) => void move(book.key, by)} onChanged={(text) => (setNote({ text, bad: false }), void again())} />
          ))}
        </ul>
      ) : (
        <p className="rd-card rd-empty">No church books yet. Add the first one above.</p>
      )}
    </>
  );
}

function BookRow({
  book,
  seed,
  first,
  last,
  fresh,
  busy,
  onMove,
  onChanged,
}: {
  book: ReadBook;
  seed: ReturnType<typeof useMe>["seed"];
  first: boolean;
  last: boolean;
  fresh: boolean;
  busy: boolean;
  onMove: (by: number) => void;
  onChanged: (said: string) => void;
}) {
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(book.title);
  const [asking, setAsking] = useState(false);
  const [working, setWorking] = useState("");
  const [error, setError] = useState({ text: "", tooBig: false });
  const fail = (text: string, tooBig = false) => setError({ text, tooBig });

  async function rename(e: FormEvent) {
    e.preventDefault();
    setWorking("Saving…");
    const result = await act("read:rename-book", () => renameReadBook({ data: { ...seed, key: book.key, title: name } }), "That didn't go through. Try again.");
    setWorking("");
    if (!result.ok) return fail(result.error);
    setRenaming(false);
    onChanged(`Renamed to “${result.title}”.`);
  }
  async function changeCover(file: File | undefined) {
    if (!file) return;
    fail("");
    setWorking("Putting on the cover…");
    let picture = "";
    try {
      picture = await coverPicture(file);
    } catch (problem) {
      setWorking("");
      return fail(problem instanceof Error ? problem.message : "That picture couldn't be used.");
    }
    const result = await act("read:cover", () => setReadCover({ data: { key: book.key, picture } }), "That didn't go through. Try again.");
    setWorking("");
    if (!result.ok) return fail(result.error);
    onChanged(`New cover on “${book.title}”.`);
  }
  async function removeCover() {
    setWorking("Taking the cover off…");
    const result = await act("read:cover-off", () => setReadCover({ data: { key: book.key, picture: "" } }), "That didn't go through. Try again.");
    setWorking("");
    if (!result.ok) return fail(result.error);
    onChanged(`“${book.title}” has its plain cover again.`);
  }
  async function upload(file: File | undefined) {
    if (!file) return;
    fail("");
    setWorking("Uploading… a long PDF takes a minute.");
    const problem = await uploadBookFile(book.key, file);
    setWorking("");
    if (problem) return fail(problem.error, problem.tooBig);
    bumpPdf(book.key);
    onChanged(`“${book.title}” is ready to read.`);
  }
  async function remove() {
    setAsking(false);
    setWorking("Removing…");
    const result = await act("read:remove-book", () => dropReadBooks({ data: { ...seed, keys: [book.key] } }), "That didn't go through. Try again.");
    setWorking("");
    if (!result.ok) return fail(result.error);
    onChanged(`“${book.title}” was removed.`);
  }

  return (
    <li className={`rd-card rd-book-row${fresh ? " is-fresh" : ""}`}>
      <div className="rd-book-row-top">
        <span className="rd-cover is-small" style={book.cover ? { backgroundImage: `url("${book.cover}")` } : { background: clothFor(book.key) }} aria-hidden="true" />
        <span className="rd-words">
          {renaming ? (
            <form className="rd-rename" onSubmit={(e) => void rename(e)}>
              <input className="ui-field" value={name} maxLength={60} autoFocus aria-label="New name for the book" onChange={(e) => setName(e.target.value)} />
              <span className="rd-btns">
                <button type="submit" className="ui-btn" disabled={!name.trim() || Boolean(working)}>
                  Save
                </button>
                <button type="button" className="ui-btn is-quiet" onClick={() => (setRenaming(false), setName(book.title))}>
                  Cancel
                </button>
              </span>
            </form>
          ) : (
            <b className="rd-book-row-name">{book.title}</b>
          )}
          <small>{kindOf(book)}</small>
        </span>
        <span className="rd-order">
          <button type="button" className="rd-round" aria-label={`Move ${book.title} up`} disabled={busy || first} onClick={() => onMove(-1)}>
            ↑
          </button>
          <button type="button" className="rd-round" aria-label={`Move ${book.title} down`} disabled={busy || last} onClick={() => onMove(1)}>
            ↓
          </button>
        </span>
      </div>
      <div className="rd-btns rd-book-keys">
        <label className="ui-btn is-quiet">
          {book.hasPdf ? "Replace file" : "Upload a file"}
          <input
            type="file"
            className="sr-only"
            accept={BOOK_FILES}
            disabled={Boolean(working)}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              void upload(file);
            }}
          />
        </label>
        <Link to="/read/book/$key" params={{ key: book.key }} search={book.hasPdf || book.hasPages ? {} : { edit: 1 as const }} className="ui-btn is-quiet rd-open-book">
          {book.hasPdf ? "Open the book" : book.hasPages ? "Open the pages" : "Write pages"}
        </Link>
        <button type="button" className="ui-btn is-quiet" onClick={() => (setRenaming(true), setName(book.title))}>
          Rename
        </button>
        <label className="ui-btn is-quiet">
          {book.cover ? "Change cover" : "Add a cover"}
          <input
            type="file"
            className="sr-only"
            accept="image/jpeg,image/png,image/webp"
            disabled={Boolean(working)}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              void changeCover(file);
            }}
          />
        </label>
        {book.cover ? (
          <button type="button" className="ui-btn is-quiet" onClick={() => void removeCover()}>
            Remove cover
          </button>
        ) : null}
        <button type="button" className="ui-btn is-quiet is-danger-text" onClick={() => setAsking(true)}>
          Remove book
        </button>
      </div>
      <CompressLine />
      {asking ? (
        <p className="rd-ask-inline" role="alert">
          Remove “{book.title}” for everyone? This can&apos;t be undone.{" "}
          <button type="button" className="ui-btn is-danger" onClick={() => void remove()}>
            Yes, remove
          </button>{" "}
          <button type="button" className="ui-btn is-quiet" onClick={() => setAsking(false)}>
            Keep it
          </button>
        </p>
      ) : null}
      {working ? (
        <p className="rd-quiet" role="status">
          {working}
        </p>
      ) : null}
      {error.text && error.tooBig ? <CompressRefusal message={error.text} /> : error.text ? <Said text={error.text} bad /> : null}
    </li>
  );
}
