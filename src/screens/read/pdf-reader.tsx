// R4 (17 Dec 2026): a church book's PDF, written fresh. Its pages one after another, scrolling down,
// in the reading column (wider on computers). Only pages near the screen are drawn; the place you
// stopped is remembered (for you, on this phone); two fingers or a double tap zoom (Ctrl + wheel on a
// computer); the slider on the right jumps through the book. With no data, a downloaded copy opens.

import { useEffect, useLayoutEffect, useRef, useState, type WheelEvent } from "react";
import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy, type RenderTask } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { useData } from "@/lib/data/use-data";
import { after } from "@/lib/data/live";
import { reportProblem } from "@/lib/data/problems";
import { fetchBookPdf } from "@/lib/porch/book-pieces";
import { ProblemNote } from "@/frame/problem";
import { keptPdf } from "./kept-books";
import { bookPlace, keepBookPlace } from "./read-store";

GlobalWorkerOptions.workerSrc = workerUrl;

const GAP = 10;
const MIN_ZOOM = 1;
const MAX_ZOOM = 3;

/** The PDF's bytes: from the church's store, or the copy downloaded to this phone when there's no data. */
async function pdfBytes(me: string, key: string): Promise<ArrayBuffer> {
  try {
    return await fetchBookPdf(key);
  } catch (error) {
    const local = await keptPdf(me, key);
    if (local) return local;
    throw navigator.onLine === false ? new Error("No data, and this PDF isn't downloaded to this phone.") : error;
  }
}

export function PdfReader({ me, bookKey, version, title }: { me: string; bookKey: string; version: number; title: string }) {
  const bytes = useData<ArrayBuffer>(me ? `read:pdf:${me}:${bookKey}:${version}` : null, () => pdfBytes(me, bookKey), { fresh: Number.MAX_SAFE_INTEGER, what: "this book", limit: 90_000 });
  const scroller = useRef<HTMLDivElement>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [bad, setBad] = useState("");
  const [count, setCount] = useState(0);
  const [ratios, setRatios] = useState<number[]>([]);
  const [width, setWidth] = useState(360);
  const [zoom, setZoom] = useState(1);
  const [page, setPage] = useState(1);
  const [near, setNear] = useState<Set<number>>(new Set());
  const [sliding, setSliding] = useState<number | null>(null);
  const restored = useRef(false);
  const hold = useRef<{ x: number; y: number; fx: number; fy: number; from: number } | null>(null);
  const zoomNow = useRef(1);
  zoomNow.current = zoom;

  // Open the PDF and learn its pages' shape, so the column is the right height before drawing.
  useEffect(() => {
    if (!bytes.data) return;
    let live = true;
    let opened: PDFDocumentProxy | null = null;
    restored.current = false;
    setBad("");
    void getDocument({ data: bytes.data.slice(0) })
      .promise.then(async (doc) => {
        opened = doc;
        if (!live) return void doc.destroy();
        const first = (await doc.getPage(1)).getViewport({ scale: 1 });
        setRatios(Array.from({ length: doc.numPages }, () => first.height / first.width));
        setCount(doc.numPages);
        setPdf(doc);
      })
      .catch((error) => {
        reportProblem("read:pdf-open", error);
        if (live) setBad("This PDF couldn't be opened. Ask an admin to upload it again.");
      });
    return () => {
      live = false;
      setPdf(null);
      void opened?.destroy();
    };
  }, [bytes.data]);

  // Pages fill the reading column.
  useLayoutEffect(() => {
    const node = scroller.current;
    if (!node) return;
    const fit = () => setWidth(Math.min(900, node.clientWidth - 16));
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(node);
    return () => watch.disconnect();
  }, []);

  const pageWidth = Math.round(width * zoom);
  const tops: number[] = [];
  let total = GAP;
  for (let i = 0; i < count; i += 1) {
    tops.push(total);
    total += Math.round(pageWidth * (ratios[i] ?? 1.4)) + GAP;
  }
  const pageAt = (y: number) => {
    let low = 0;
    let high = tops.length - 1;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      if (tops[mid] <= y) low = mid;
      else high = mid - 1;
    }
    return low;
  };

  /** Which pages to draw (those on screen and a couple either side), the page number, and the place. */
  function look() {
    const node = scroller.current;
    if (!node || !count) return;
    const top = node.scrollTop;
    const first = pageAt(Math.max(0, top - node.clientHeight));
    const last = pageAt(top + node.clientHeight * 2);
    const next = new Set<number>();
    for (let i = Math.max(0, first - 1); i <= Math.min(count - 1, last + 1); i += 1) next.add(i);
    setNear((now) => (now.size === next.size && [...next].every((i) => now.has(i)) ? now : next));
    const index = pageAt(top + node.clientHeight * 0.35);
    const height = Math.round(pageWidth * (ratios[index] ?? 1.4));
    setPage(index + 1);
    if (restored.current) keepBookPlace(bookKey, index + 1 + Math.min(0.999, Math.max(0, (top - tops[index]) / Math.max(1, height))));
  }

  // Back where you stopped.
  useLayoutEffect(() => {
    const node = scroller.current;
    if (!node || !count || restored.current) return;
    const place = bookPlace(bookKey);
    if (place >= 1) {
      const index = Math.min(count - 1, Math.floor(place) - 1);
      node.scrollTop = tops[index] + (place - Math.floor(place)) * Math.round(pageWidth * (ratios[index] ?? 1.4));
    }
    restored.current = true;
    look();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count, width]);

  // Zooming keeps the spot under the fingers still.
  useLayoutEffect(() => {
    const node = scroller.current;
    const at = hold.current;
    if (!node || !at) return;
    const scale = zoom / at.from;
    node.scrollLeft = at.x * scale - at.fx;
    node.scrollTop = at.y * scale - at.fy;
    hold.current = null;
    look();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoom]);

  function zoomTo(next: number, fx: number, fy: number) {
    const node = scroller.current;
    if (!node) return;
    const to = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next));
    const from = zoomNow.current;
    if (Math.abs(to - from) < 0.01) return;
    if (!hold.current) hold.current = { x: node.scrollLeft + fx, y: node.scrollTop + fy, fx, fy, from };
    zoomNow.current = to;
    setZoom(to);
  }

  // Two fingers zoom; a double tap goes in and back out.
  useEffect(() => {
    const node = scroller.current;
    if (!node) return;
    let pinch: { dist: number; zoom: number } | null = null;
    let lastTap = 0;
    const spread = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const start = (e: TouchEvent) => {
      if (e.touches.length === 2) pinch = { dist: spread(e.touches), zoom: zoomNow.current };
      else if (e.touches.length === 1) {
        const now = e.timeStamp;
        if (now - lastTap < 300) {
          const box = node.getBoundingClientRect();
          zoomTo(zoomNow.current > 1.05 ? 1 : 2, e.touches[0].clientX - box.left, e.touches[0].clientY - box.top);
          lastTap = 0;
        } else lastTap = now;
      }
    };
    const move = (e: TouchEvent) => {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault();
      const box = node.getBoundingClientRect();
      zoomTo((pinch.zoom * spread(e.touches)) / pinch.dist, (e.touches[0].clientX + e.touches[1].clientX) / 2 - box.left, (e.touches[0].clientY + e.touches[1].clientY) / 2 - box.top);
    };
    const end = (e: TouchEvent) => {
      if (e.touches.length < 2) pinch = null;
    };
    node.addEventListener("touchstart", start, { passive: true });
    node.addEventListener("touchmove", move, { passive: false });
    node.addEventListener("touchend", end);
    node.addEventListener("touchcancel", end);
    return () => {
      node.removeEventListener("touchstart", start);
      node.removeEventListener("touchmove", move);
      node.removeEventListener("touchend", end);
      node.removeEventListener("touchcancel", end);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count]);

  function onWheel(e: WheelEvent<HTMLDivElement>) {
    if (!e.ctrlKey) return;
    const box = e.currentTarget.getBoundingClientRect();
    zoomTo(zoomNow.current * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX - box.left, e.clientY - box.top);
  }
  function jump(to: number) {
    const node = scroller.current;
    if (!node || !count) return;
    node.scrollTop = tops[Math.min(count - 1, Math.max(0, to - 1))] - GAP / 2;
    look();
  }
  const track = useRef<HTMLDivElement>(null);
  const slideAt = (y: number) => {
    const box = track.current?.getBoundingClientRect();
    if (!box || !count) return 1;
    return Math.min(count, Math.max(1, Math.round(Math.min(1, Math.max(0, (y - box.top) / box.height)) * (count - 1)) + 1));
  };
  const knob = count > 1 ? ((sliding ?? page) - 1) / (count - 1) : 0;

  return (
    <div className="rd-pdf" aria-label={title}>
      <div ref={scroller} className="rd-pdf-scroll" onScroll={look} onWheel={onWheel} tabIndex={0}>
        {bytes.status === "problem" && !bytes.data ? (
          <ProblemNote words={bytes.problem ?? "This book couldn't open."} onRetry={bytes.retry} />
        ) : bad ? (
          <p className="rd-card rd-empty">{bad}</p>
        ) : !count ? (
          <p className="rd-quiet rd-pdf-note" role="status">
            Opening the book…
          </p>
        ) : null}
        <div className="rd-pdf-column" style={{ width: pageWidth + 16, height: total }}>
          {tops.map((top, index) => (
            <PdfPage
              key={index}
              pdf={pdf}
              index={index}
              top={top}
              width={pageWidth}
              height={Math.round(pageWidth * (ratios[index] ?? 1.4))}
              draw={near.has(index)}
              onShape={(ratio) =>
                setRatios((now) => {
                  if (Math.abs((now[index] ?? 0) - ratio) < 0.002) return now;
                  const next = now.slice();
                  next[index] = ratio;
                  return next;
                })
              }
            />
          ))}
        </div>
      </div>
      {count ? (
        <span className="rd-pdf-count" aria-live="polite">
          {page} / {count}
        </span>
      ) : null}
      {count > 1 ? (
        <div
          ref={track}
          className={`rd-pdf-track${sliding !== null ? " is-sliding" : ""}`}
          role="slider"
          aria-label="Page"
          aria-valuemin={1}
          aria-valuemax={count}
          aria-valuenow={sliding ?? page}
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "PageDown") jump(page + 1);
            if (e.key === "ArrowUp" || e.key === "PageUp") jump(page - 1);
          }}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            setSliding(slideAt(e.clientY));
          }}
          onPointerMove={(e) => {
            if (sliding === null) return;
            const next = slideAt(e.clientY);
            if (next !== sliding) setSliding(next);
          }}
          onPointerUp={(e) => {
            const next = slideAt(e.clientY);
            setSliding(null);
            jump(next);
          }}
          onPointerCancel={() => setSliding(null)}
        >
          <span className="rd-pdf-rail" />
          <span className="rd-pdf-knob" style={{ top: `${knob * 100}%` }}>
            {sliding !== null ? (
              <b>
                Page {sliding} of {count}
              </b>
            ) : null}
          </span>
        </div>
      ) : null}
    </div>
  );
}

function PdfPage({ pdf, index, top, width, height, draw, onShape }: { pdf: PDFDocumentProxy | null; index: number; top: number; width: number; height: number; draw: boolean; onShape: (ratio: number) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [drawn, setDrawn] = useState(false);

  useEffect(() => {
    const node = canvas.current;
    if (!draw || !pdf || !node) {
      // Far away: let the picture go, to save memory.
      if (!draw && node && drawn) {
        node.width = 0;
        node.height = 0;
        setDrawn(false);
      }
      return;
    }
    let task: RenderTask | null = null;
    let live = true;
    // A short wait, so fast scrolling and pinching don't redraw at every step.
    const stop = after(`read:pdf-page:${index}`, drawn ? 180 : 40, () => {
      void pdf
        .getPage(index + 1)
        .then((p) => {
          if (!live) return;
          const base = p.getViewport({ scale: 1 });
          onShape(base.height / base.width);
          let scale = (width / base.width) * Math.min(2, window.devicePixelRatio || 1);
          // Each page stays under ~5 million pixels, even zoomed in.
          const pixels = base.width * base.height * scale * scale;
          if (pixels > 5_000_000) scale *= Math.sqrt(5_000_000 / pixels);
          const view = p.getViewport({ scale });
          const scratch = document.createElement("canvas");
          scratch.width = Math.floor(view.width);
          scratch.height = Math.floor(view.height);
          const context = scratch.getContext("2d");
          if (!context) return;
          task = p.render({ canvasContext: context, viewport: view });
          return task.promise.then(() => {
            const target = canvas.current;
            if (!live || !target) return;
            target.width = scratch.width;
            target.height = scratch.height;
            target.getContext("2d")?.drawImage(scratch, 0, 0);
            setDrawn(true);
          });
        })
        .catch((error: unknown) => {
          // Scrolling away cancels a drawing on purpose; anything else is a real problem.
          if (!(error instanceof Error && error.name === "RenderingCancelledException")) reportProblem("read:pdf-page", error);
        });
    });
    return () => {
      live = false;
      stop();
      task?.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draw, pdf, index, width]);

  return (
    <div className="rd-pdf-page" style={{ top, width, height }}>
      {!drawn ? <span className="rd-pdf-no">{index + 1}</span> : null}
      <canvas ref={canvas} />
    </div>
  );
}
