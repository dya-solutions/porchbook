// R5 (18 Dec 2026): my photo, written fresh. On my own page the photo has a camera button; the chosen
// photo opens in a panel where I drag and pinch (or use the slider) to fit my face in the circle.
// Saved as a small square; the top bar and my page change at once.

import { useRef, useState, type PointerEvent } from "react";
import { Camera } from "lucide-react";
import { setData } from "@/lib/data/store";
import { removeFace, setMyFace } from "@/lib/porch/faces";
import { act } from "@/ui/act";
import { Face, Said } from "@/ui/parts";
import { Sheet } from "@/ui/sheet";
import { useMe } from "@/screens/porch/porch-data";
import { freshenPeople } from "./people-data";

const VIEW = 280; // the square on screen
const HOLE = 240; // the circle inside it
const OUT = 320; // the saved photo, in pixels

export function FacePicker({ name, imageUrl }: { name: string; imageUrl: string | null }) {
  const me = useMe();
  const [picked, setPicked] = useState<HTMLImageElement | null>(null);
  const [said, setSaid] = useState("");

  function choose(file: File | undefined) {
    if (!file) return;
    if (file.type && !file.type.startsWith("image/")) return setSaid("Choose a photo.");
    const img = new Image();
    img.onload = () => setPicked(img);
    img.onerror = () => setSaid("That photo couldn't be opened. Try another.");
    img.src = URL.createObjectURL(file);
  }

  function done(url: string | null) {
    if (picked) URL.revokeObjectURL(picked.src);
    setPicked(null);
    setData<string | null>(`people:face:${me.id}`, () => url);
    freshenPeople();
  }

  return (
    <div className="pp-face-pick">
      {/* A label around the file box: the way phones reliably open the photo picker. */}
      <label className="pp-face-btn" aria-label="Change your photo">
        <Face name={name} imageUrl={imageUrl} id={me.id} size={76} />
        <span className="pp-face-cam" aria-hidden="true">
          <Camera size={16} strokeWidth={2.2} />
        </span>
        <input
          type="file"
          accept="image/*"
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            setSaid("");
            choose(file);
          }}
        />
      </label>
      <Said text={said} bad />
      <Sheet
        open={Boolean(picked)}
        onClose={() => {
          if (picked) URL.revokeObjectURL(picked.src);
          setPicked(null);
        }}
        title="Your photo"
        tag="people:photo"
        closeLabel="Cancel"
      >
        {picked ? <Cropper img={picked} hasPhoto={Boolean(imageUrl)} onDone={done} /> : null}
      </Sheet>
    </div>
  );
}

function Cropper({ img, hasPhoto, onDone }: { img: HTMLImageElement; hasPhoto: boolean; onDone: (url: string | null) => void }) {
  // The photo starts covering the circle; then it's dragged and pinched.
  const base = Math.max(HOLE / img.width, HOLE / img.height);
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const start = useRef<{ x: number; y: number; px: number; py: number; dist: number; zoom: number } | null>(null);

  const scale = base * zoom;
  const w = img.width * scale;
  const h = img.height * scale;
  // The circle is always covered.
  const keepIn = (x: number, y: number, s = scale) => {
    const mx = Math.max(0, (img.width * s - HOLE) / 2);
    const my = Math.max(0, (img.height * s - HOLE) / 2);
    return { x: Math.min(mx, Math.max(-mx, x)), y: Math.min(my, Math.max(-my, y)) };
  };
  const zoomTo = (next: number) => {
    setZoom(next);
    setPos((now) => keepIn(now.x, now.y, base * next));
  };

  function down(event: PointerEvent) {
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const list = [...pointers.current.values()];
    const dist = list.length > 1 ? Math.hypot(list[0].x - list[1].x, list[0].y - list[1].y) : 0;
    start.current = { x: event.clientX, y: event.clientY, px: pos.x, py: pos.y, dist, zoom };
  }
  function move(event: PointerEvent) {
    if (!pointers.current.has(event.pointerId) || !start.current) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const list = [...pointers.current.values()];
    if (list.length > 1 && start.current.dist) {
      const dist = Math.hypot(list[0].x - list[1].x, list[0].y - list[1].y);
      zoomTo(Math.min(4, Math.max(1, (start.current.zoom * dist) / start.current.dist)));
      return;
    }
    setPos(keepIn(start.current.px + event.clientX - start.current.x, start.current.py + event.clientY - start.current.y));
  }
  function up(event: PointerEvent) {
    pointers.current.delete(event.pointerId);
    const list = [...pointers.current.values()];
    start.current = list.length ? { x: list[0].x, y: list[0].y, px: pos.x, py: pos.y, dist: 0, zoom } : null;
  }

  async function save() {
    setBusy(true);
    setSaid("");
    const canvas = document.createElement("canvas");
    canvas.width = OUT;
    canvas.height = OUT;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      setBusy(false);
      return setSaid("This phone couldn't prepare the photo. Try another.");
    }
    const k = OUT / HOLE;
    ctx.fillStyle = "#111";
    ctx.fillRect(0, 0, OUT, OUT);
    ctx.drawImage(img, (HOLE / 2 - w / 2 + pos.x) * k, (HOLE / 2 - h / 2 + pos.y) * k, w * k, h * k);
    let quality = 0.82;
    let data = canvas.toDataURL("image/jpeg", quality);
    while (data.length > 60_000 && quality > 0.5) {
      quality -= 0.08;
      data = canvas.toDataURL("image/jpeg", quality);
    }
    const result = await act("people:save-photo", () => setMyFace({ data: { image: data.slice(data.indexOf(",") + 1) } }), "Your photo didn't save. Try again.");
    setBusy(false);
    if (!result.ok) return setSaid(result.error);
    onDone(result.imageUrl);
  }

  async function remove() {
    setBusy(true);
    const result = await act("people:remove-own-photo", () => removeFace({ data: { userId: "" } }), "Couldn't remove it. Try again.");
    setBusy(false);
    if (!result.ok) return setSaid(result.error);
    onDone(null);
  }

  return (
    <div className="pp-crop">
      <div className="pp-crop-view" style={{ width: VIEW, height: VIEW }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <img src={img.src} alt="" draggable={false} style={{ width: w, height: h, left: VIEW / 2 - w / 2 + pos.x, top: VIEW / 2 - h / 2 + pos.y }} />
        <span className="pp-crop-hole" style={{ inset: (VIEW - HOLE) / 2 }} />
      </div>
      <input type="range" min={1} max={4} step={0.01} value={zoom} aria-label="Zoom" className="pp-crop-zoom" onChange={(event) => zoomTo(Number(event.target.value))} />
      <p className="pp-hint">Drag and pinch to fit your face in the circle.</p>
      <Said text={said} bad />
      <div className="pp-actions">
        <button type="button" className="ui-btn" disabled={busy} onClick={() => void save()}>
          {busy ? "Saving…" : "Use this photo"}
        </button>
        {hasPhoto ? (
          <button type="button" className="ui-btn is-quiet" disabled={busy} onClick={() => void remove()}>
            Remove my photo
          </button>
        ) : null}
      </div>
    </div>
  );
}
