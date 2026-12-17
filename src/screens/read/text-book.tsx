// R4 (17 Dec 2026): a church book made from a Word, EPUB or text file, written fresh. It reads as one
// calm column you scroll (the old page-turning book is gone on purpose: it hid words on small phones
// and was slow on older ones), at your text size and reading look, with Contents to jump to a chapter.
// The place you stopped is remembered for you on this phone.

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { List } from "lucide-react";
import { contentsOf, dressBook, type BookBlock, type BookMeta, type DisplayPage, type LibraryPages } from "@/lib/porch/pdf-book";
import { Sheet } from "@/ui/sheet";
import { bookPlace, keepBookPlace } from "./read-store";

/** One page's words as paragraphs and headings. */
function Blocks({ page }: { page: DisplayPage }) {
  const out: ReactNode[] = [];
  let words: ReactNode[] = [];
  let style = "";
  const flush = () => {
    if (words.length) out.push(<p key={out.length} className={style}>{words}</p>);
    words = [];
  };
  page.blocks.forEach((block: BookBlock, i) => {
    if (block.kind === "scene") {
      flush();
      out.push(
        <p key={`s${i}`} className="rd-scene" aria-hidden="true">
          * * *
        </p>,
      );
    } else if (block.kind === "image" && block.src) {
      flush();
      out.push(
        <figure key={`i${i}`} className="rd-book-picture">
          <img src={block.src} alt={block.text || ""} loading="lazy" />
          {block.text ? <figcaption>{block.text}</figcaption> : null}
        </figure>,
      );
    } else if (block.role === "kicker" || block.role === "numeral") {
      flush();
      out.push(
        <p key={`k${i}`} className="rd-kicker">
          {block.text}
        </p>,
      );
    } else if (block.kind === "heading") {
      flush();
      const chapter = block.role === "chapter" ? /^chapter\s+(\d+)\b[:.\s-]*(.*)$/i.exec(block.text) : null;
      if (chapter) {
        out.push(
          <p key={`c${i}`} className="rd-kicker">
            Chapter {chapter[1]}
          </p>,
        );
        if (chapter[2]) out.push(<h2 key={`h${i}`}>{chapter[2]}</h2>);
      } else out.push(block.role === "section" || block.sub ? <h3 key={`h${i}`}>{block.text}</h3> : <h2 key={`h${i}`}>{block.text}</h2>);
    } else {
      if (!words.length || block.fresh || block.verse) {
        flush();
        style = [block.quote ? "is-quote" : "", block.italic ? "is-italic" : ""].filter(Boolean).join(" ");
      } else words.push(" ");
      if (block.verse) words.push(<sup key={`v${i}`}>{block.verse}</sup>);
      words.push(block.italic && !style.includes("is-italic") ? <em key={`e${i}`}>{block.text}</em> : block.text);
      if (block.reference) {
        flush();
        out.push(
          <p key={`r${i}`} className="rd-quote-ref">
            {block.reference.startsWith("—") ? block.reference : `— ${block.reference}`}
          </p>,
        );
      }
    }
  });
  flush();
  return <>{out}</>;
}

export function TextBook({ bookKey, title, pages, meta }: { bookKey: string; title: string; pages: LibraryPages; meta: BookMeta }) {
  const sheets = useMemo(() => dressBook(pages, "normal", { title, author: meta.author, summary: meta.summary, cover: meta.cover }), [pages, title, meta.author, meta.summary, meta.cover]);
  const entries = useMemo(() => contentsOf(sheets), [sheets]);
  const [contents, setContents] = useState(false);
  const holder = useRef<HTMLDivElement>(null);
  const ready = useRef(false);

  // Back where you stopped; then remember the page at the top as you read.
  useEffect(() => {
    const place = bookPlace(bookKey);
    if (place >= 1) document.getElementById(`rd-page-${Math.floor(place) - 1}`)?.scrollIntoView({ block: "start" });
    ready.current = true;
    const seen = new IntersectionObserver(
      (list) => {
        const top = list.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        const index = Number(top?.target.getAttribute("data-page"));
        if (ready.current && Number.isFinite(index)) keepBookPlace(bookKey, index + 1);
      },
      { rootMargin: "-10% 0px -75% 0px" },
    );
    holder.current?.querySelectorAll("[data-page]").forEach((el) => seen.observe(el));
    return () => seen.disconnect();
  }, [bookKey, sheets]);

  return (
    <div ref={holder} className="rd-textbook">
      {entries.length ? (
        <button type="button" className="ui-btn is-quiet rd-contents-btn" onClick={() => setContents(true)}>
          <List size={18} aria-hidden="true" /> Contents
        </button>
      ) : null}
      {sheets.map((page, index) =>
        page.face === "rear" || (page.face === "contents" && !page.entries.length) ? null : (
          <section key={index} id={`rd-page-${index}`} data-page={index} className={`rd-sheet is-${page.face}`}>
            {page.face === "cover" ? (
              <div className="rd-book-cover" style={page.cover ? { backgroundImage: `url("${page.cover}")` } : { background: page.tone }}>
                {page.cover ? null : (
                  <>
                    <h1>{page.bookTitle}</h1>
                    {page.author ? <p>{page.author}</p> : null}
                  </>
                )}
              </div>
            ) : page.face === "contents" ? (
              <>
                <h2>Contents</h2>
                <ol className="rd-toc">
                  {page.entries.map((entry) => (
                    <li key={`${entry.page}:${entry.title}`}>
                      <a href={`#rd-page-${entry.page}`} onClick={(e) => (e.preventDefault(), document.getElementById(`rd-page-${entry.page}`)?.scrollIntoView({ behavior: "smooth" }))}>
                        {entry.title}
                      </a>
                    </li>
                  ))}
                </ol>
              </>
            ) : (
              <Blocks page={page} />
            )}
          </section>
        ),
      )}
      <Sheet open={contents} onClose={() => setContents(false)} title="Contents" tag="book:contents">
        <div className="rd-hits">
          {entries.map((entry) => (
            <button
              key={`${entry.page}:${entry.title}`}
              type="button"
              onClick={() => {
                setContents(false);
                document.getElementById(`rd-page-${entry.page}`)?.scrollIntoView({ block: "start" });
              }}
            >
              <strong>{entry.title}</strong>
              {entry.printed ? <span>Page {entry.printed}</span> : null}
            </button>
          ))}
        </div>
      </Sheet>
    </div>
  );
}
