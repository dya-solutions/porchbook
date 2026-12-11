// 11 Dec 2026: Manage books (Read → Church books → Manage books, and Manage → Tour). One plain page
// for a church's admins: add a book (title, an optional cover picture, then a PDF or written pages),
// rename it, change its cover, put the books in order, and remove one. Members never see this page:
// they see the tidy shelf of covers on Read.
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { useCurrentUser } from "@/lib/auth/use-current-user";
import { uploadDirect } from "@/lib/porch/direct-upload";
import { CompressLine, CompressRefusal } from "@/components/porch/compress-help";
import { addReadBook, dropReadBooks, loadReadShelf, renameReadBook, setReadCover, setReadOrder, type ReadBook } from "@/lib/porch/read";

const STANDING = new Set(["bible", "devotion", "notebook"]);
const COVER_COLOURS = ["#24331A", "#2A2F3E", "#3A2A2A", "#33301A", "#1F3333"];

/** The same plain coloured cover the shelf shows when a book has no picture. */
export function bookColour(key: string) {
  let sum = 0;
  for (const ch of key) sum = (sum + ch.charCodeAt(0)) % 997;
  return COVER_COLOURS[sum % COVER_COLOURS.length];
}

/** A cover photo made small on the phone (at most 480 × 640, JPEG), so it uploads quickly. */
async function coverPicture(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Use a photo (JPEG or PNG).");
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, 480 / img.naturalWidth, 640 / img.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** 12 Dec 2026: 25 MB a book file (8 MB before). */
const BOOK_MAX = 25 * 1024 * 1024;

/** Null when it worked; else the message, and whether it was refused for size (a PDF gets the compress button). */
async function uploadBookFile(key: string, file: File): Promise<{ error: string; tooBig: boolean } | null> {
  const kind = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (!["pdf", "txt", "text", "docx", "epub"].includes(kind)) return { error: "Use a PDF, Word, EPUB, or text file.", tooBig: false };
  if (file.size > BOOK_MAX) return { error: "That file is too large: 25 MB at most.", tooBig: kind === "pdf" };
  // 12 Dec 2026: straight to storage, so files over 4.5 MB work online too.
  const result = await uploadDirect("/api/read-pdf", file, { key });
  if (!result.ok) return { error: result.error ?? "Couldn't put that file in the book.", tooBig: kind === "pdf" && result.tooBig === true };
  // 12 Dec 2026: the PDF's first page becomes the cover (unless the admin chose their own).
  if (kind === "pdf") {
    const { autoCover } = await import("@/lib/porch/pdf-cover");
    await autoCover(key, file);
  }
  return null;
}

function kindOf(book: ReadBook) {
  if (book.hasPdf) return "PDF";
  if (book.hasPages) return "Written pages";
  return "Empty: upload a PDF or write pages";
}

export function ManageBooks() {
  const user = useCurrentUser();
  const seed = { displayName: user?.displayName ?? "", email: user?.primaryEmail ?? null, imageUrl: user?.profileImageUrl ?? null };
  const [books, setBooks] = useState<ReadBook[] | null>(null);
  const [admin, setAdmin] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState("");
  const [cover, setCover] = useState<File | null>(null);
  const [fresh, setFresh] = useState("");
  const coverInput = useRef<HTMLInputElement>(null);

  async function reload() {
    const result = await loadReadShelf({ data: seed }).catch(() => null);
    if (!result?.ok) {
      setNote("Couldn't open the books. Check the connection and try again.");
      setBooks([]);
      return;
    }
    setAdmin(result.isFounder);
    setBooks(result.books.filter((book) => !STANDING.has(book.key) && book.title !== "Notebook"));
    try {
      sessionStorage.removeItem("porch-read-shelf");
    } catch {
      /* fine */
    }
  }

  useEffect(() => {
    if (!user?.id) return;
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  async function add(event: FormEvent) {
    event.preventDefault();
    if (!title.trim() || busy) return;
    setBusy(true);
    setNote("");
    const result = await addReadBook({ data: { ...seed, title } }).catch(() => null);
    if (!result?.ok) {
      setBusy(false);
      setNote(result?.error ?? "That didn't go through.");
      return;
    }
    if (cover && result.key) {
      const picture = await coverPicture(cover).catch(() => "");
      if (picture) await setReadCover({ data: { key: result.key, picture } }).catch(() => null);
    }
    setTitle("");
    setCover(null);
    if (coverInput.current) coverInput.current.value = "";
    setFresh(result.key ?? "");
    await reload();
    setBusy(false);
    setNote(`Added. Now upload a PDF or write its pages.`);
  }

  async function move(key: string, by: number) {
    if (!books || busy) return;
    const at = books.findIndex((book) => book.key === key);
    const to = at + by;
    if (at < 0 || to < 0 || to >= books.length) return;
    const next = [...books];
    const [moved] = next.splice(at, 1);
    next.splice(to, 0, moved);
    setBooks(next);
    setBusy(true);
    const result = await setReadOrder({ data: { keys: next.map((book) => book.key) } }).catch(() => null);
    setBusy(false);
    if (!result?.ok) {
      setBooks(books);
      setNote(result?.error ?? "That didn't go through.");
    }
  }

  if (!books) return <p className="pb-quiet">Opening the books…</p>;
  if (!admin) {
    return (
      <div className="mbk-page">
        <h1 className="pb-ttl mbk-title">Church books</h1>
        <p className="pb-quiet">Only your church&apos;s admins can add or change books.</p>
        <Link to="/read" className="pb-btn2">Back to Read</Link>
      </div>
    );
  }

  return (
    <div className="mbk-page">
      <h1 className="pb-ttl mbk-title">Manage books</h1>
      <p className="pb-quiet mbk-lead">The books your members see under Read → Church books, in this order.</p>

      <form className="pb-card mbk-add" onSubmit={(event) => void add(event)}>
        <h2 className="pb-ttl mbk-sub">Add a book</h2>
        <label className="ofc-lbl">
          Book title
          <input className="ofc-input" value={title} maxLength={60} onChange={(event) => setTitle(event.target.value)} placeholder="For example: Foundations of Faith" />
        </label>
        <div className="ofc-lbl">
          Cover picture (optional)
          <label className="pb-btn2 mbk-key mbk-pick">
            {cover ? "Choose another picture" : "Choose a picture"}
            <input
              ref={coverInput}
              className="sr-only"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(event) => setCover(event.target.files?.[0] ?? null)}
            />
          </label>
          {cover ? <span className="mbk-file">{cover.name}</span> : null}
        </div>
        <p className="pb-quiet mbk-small">After adding it, upload the book as a PDF (up to 25 MB), or write its pages in Porchbook.</p>
        <p className="mbk-small">
          <CompressLine />
        </p>
        <button type="submit" className="pb-btn" disabled={busy || !title.trim()}>
          {busy ? "Adding…" : "Add book"}
        </button>
      </form>

      {note ? <p className="mbk-note" role="status">{note}</p> : null}

      <h2 className="ofc-sec mbk-sec">Your church&apos;s books ({books.length})</h2>
      {books.length ? (
        <ul className="mbk-list">
          {books.map((book, index) => (
            <BookRow
              key={book.key}
              book={book}
              first={index === 0}
              last={index === books.length - 1}
              fresh={book.key === fresh}
              busy={busy}
              onMove={(by) => void move(book.key, by)}
              onChanged={(said) => {
                setNote(said);
                void reload();
              }}
              seed={seed}
            />
          ))}
        </ul>
      ) : (
        <p className="pb-card read-empty">No church books yet. Add the first one above.</p>
      )}
    </div>
  );
}

function BookRow({
  book,
  first,
  last,
  fresh,
  busy,
  onMove,
  onChanged,
  seed,
}: {
  book: ReadBook;
  first: boolean;
  last: boolean;
  fresh: boolean;
  busy: boolean;
  onMove: (by: number) => void;
  onChanged: (said: string) => void;
  seed: { displayName: string; email: string | null; imageUrl: string | null };
}) {
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(book.title);
  const [asking, setAsking] = useState(false);
  const [working, setWorking] = useState("");
  const [error, setError] = useState("");
  const [tooBig, setTooBig] = useState(false);

  async function rename(event: FormEvent) {
    event.preventDefault();
    setWorking("Saving…");
    const result = await renameReadBook({ data: { ...seed, key: book.key, title: name } }).catch(() => null);
    setWorking("");
    if (!result?.ok) return setError(result?.error ?? "That didn't go through.");
    setRenaming(false);
    onChanged(`Renamed to “${result.title}”.`);
  }

  async function changeCover(file: File | undefined) {
    if (!file) return;
    setError("");
    setWorking("Putting on the cover…");
    const picture = await coverPicture(file).catch((problem: Error) => {
      setError(problem.message);
      return "";
    });
    if (!picture) return setWorking("");
    const result = await setReadCover({ data: { key: book.key, picture } }).catch(() => null);
    setWorking("");
    if (!result?.ok) return setError(result?.error ?? "That didn't go through.");
    onChanged(`New cover on “${book.title}”.`);
  }

  async function removeCover() {
    setWorking("Taking the cover off…");
    const result = await setReadCover({ data: { key: book.key, picture: "" } }).catch(() => null);
    setWorking("");
    if (!result?.ok) return setError(result?.error ?? "That didn't go through.");
    onChanged(`“${book.title}” has its plain cover again.`);
  }

  async function upload(file: File | undefined) {
    if (!file) return;
    setError("");
    setWorking("Uploading… a long PDF takes a minute.");
    setTooBig(false);
    const problem = await uploadBookFile(book.key, file);
    setWorking("");
    if (problem) {
      setTooBig(problem.tooBig);
      return setError(problem.error);
    }
    onChanged(`“${book.title}” is ready to read.`);
  }

  async function remove() {
    setAsking(false);
    setWorking("Removing…");
    const result = await dropReadBooks({ data: { ...seed, keys: [book.key] } }).catch(() => null);
    setWorking("");
    if (!result?.ok) return setError(result?.error ?? "That didn't go through.");
    onChanged(`“${book.title}” was removed.`);
  }

  return (
    <li className={`pb-card mbk-book${fresh ? " is-fresh" : ""}`}>
      <div className="mbk-book-top">
        <span className="mbk-cover" style={book.cover ? { backgroundImage: `url("${book.cover}")` } : { background: bookColour(book.key) }} aria-hidden="true" />
        <span className="mbk-words">
          {renaming ? (
            <form className="mbk-rename" onSubmit={(event) => void rename(event)}>
              <input className="ofc-input" value={name} maxLength={60} autoFocus aria-label="New name for the book" onChange={(event) => setName(event.target.value)} />
              <span className="mbk-rename-keys">
                <button type="submit" className="pb-btn" disabled={!name.trim() || Boolean(working)}>Save</button>
                <button type="button" className="pb-btn2" onClick={() => { setRenaming(false); setName(book.title); }}>Cancel</button>
              </span>
            </form>
          ) : (
            <b>{book.title}</b>
          )}
          <small>{kindOf(book)}</small>
        </span>
        <span className="mbk-order">
          <button type="button" className="mg-arrow" aria-label={`Move ${book.title} up`} disabled={busy || first} onClick={() => onMove(-1)}>
            ↑
          </button>
          <button type="button" className="mg-arrow" aria-label={`Move ${book.title} down`} disabled={busy || last} onClick={() => onMove(1)}>
            ↓
          </button>
        </span>
      </div>
      <div className="mbk-keys">
        <label className="pb-btn2 mbk-key">
          {book.hasPdf ? "Replace PDF" : "Upload a PDF"}
          <input type="file" className="sr-only" accept=".pdf,.txt,.docx,.epub,application/pdf,text/plain" disabled={Boolean(working)} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; void upload(file); }} />
        </label>
        <Link to="/read" search={{ open: book.key } as never} className="pb-btn2 mbk-key">
          {book.hasPdf ? "Open the book" : book.hasPages ? "Edit the pages" : "Write pages"}
        </Link>
        <button type="button" className="pb-btn2 mbk-key" onClick={() => { setRenaming(true); setName(book.title); }}>
          Rename
        </button>
        <label className="pb-btn2 mbk-key">
          {book.cover ? "Change cover" : "Add a cover"}
          <input type="file" className="sr-only" accept="image/jpeg,image/png,image/webp" disabled={Boolean(working)} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; void changeCover(file); }} />
        </label>
        {book.cover ? (
          <button type="button" className="pb-btn2 mbk-key" onClick={() => void removeCover()}>
            Remove cover
          </button>
        ) : null}
        <button type="button" className="pb-btn2 mbk-key is-danger" onClick={() => setAsking(true)}>
          Remove book
        </button>
      </div>
      <p className="mbk-small">
        <CompressLine />
      </p>
      {asking ? (
        <p className="mbk-ask" role="alert">
          Remove “{book.title}” for everyone? This can&apos;t be undone.{" "}
          <button type="button" className="pb-btn mbk-key is-danger-fill" onClick={() => void remove()}>Yes, remove</button>{" "}
          <button type="button" className="pb-btn2 mbk-key" onClick={() => setAsking(false)}>Keep it</button>
        </p>
      ) : null}
      {working ? <p className="pb-quiet mbk-small" role="status">{working}</p> : null}
      {error && tooBig ? (
        <p className="mbk-small">
          <CompressRefusal message={error} />
        </p>
      ) : error ? (
        <p className="mbk-error" role="alert">{error}</p>
      ) : null}
    </li>
  );
}
