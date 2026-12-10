// N6: the church's invite QR code (decision 31). It simply holds the invite link
// (porchbook.app/join/CODE), so any phone camera opens it: someone new creates an account and
// lands on the join form; someone signed in goes straight to it. The code is made here in the
// browser (the free "qrcode" library): no outside service.
// 10 Dec 2026: the new card design (src/lib/porch/join-qr.ts): rounded olive dots, the Porchbook
// mark in the middle, the church's name in Fredoka. Error correction H, proven to scan by the test.
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { joinQrPng, joinQrSvg } from "@/lib/porch/join-qr";

const fileName = (churchName: string) => churchName.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "porch";

function save(href: string, name: string) {
  const a = document.createElement("a");
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function InviteQr({ link, churchName, code }: { link: string; churchName: string; code: string }) {
  const card = useMemo(() => (link ? joinQrSvg(link, churchName).svg : ""), [link, churchName]);
  const [showing, setShowing] = useState(false);
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!showing) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setShowing(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showing]);

  async function download() {
    setNote("");
    try {
      save(await joinQrPng(link, churchName), `${fileName(churchName)}-join-QR.png`);
      setNote("Saved as a large picture, ready to print or share.");
    } catch {
      setNote("Couldn't make the picture. Try again.");
    }
  }

  function downloadSvg() {
    const url = URL.createObjectURL(new Blob([card], { type: "image/svg+xml" }));
    save(url, `${fileName(churchName)}-join-QR.svg`);
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    setNote("Saved as an SVG, for printers and designers.");
  }

  return (
    <div className="pb-card" style={{ marginTop: 16, padding: 16, display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
      <p className="ofc-lbl" style={{ margin: 0, alignSelf: "flex-start" }}>QR code</p>
      <div className="join-qr-card" dangerouslySetInnerHTML={{ __html: card }} />
      <p className="pb-quiet" style={{ margin: 0, fontSize: 14, textAlign: "center", lineHeight: 1.45 }}>
        People scan it with their phone camera. New people make an account first; then they go straight to the join form.
      </p>
      <div className="ofc-admin" style={{ width: "100%" }}>
        <button type="button" className="pb-btn" onClick={() => setShowing(true)} disabled={!card}>
          Show it big
        </button>
        <button type="button" className="pb-btn2" onClick={() => void download()} disabled={!card}>
          Download for printing
        </button>
      </div>
      <button type="button" className="pb-link" style={{ color: "var(--pb-main)" }} onClick={downloadSvg} disabled={!card}>
        Download as SVG
      </button>
      {note ? <p className="pb-quiet" role="status" style={{ margin: 0, fontSize: 14 }}>{note}</p> : null}
      {showing ? createPortal(
        <div className="qr-big" role="dialog" aria-modal="true" aria-label={`QR code to join ${churchName}`} onClick={() => setShowing(false)}>
          <div className="join-qr-card is-big" dangerouslySetInnerHTML={{ __html: card }} />
          <p className="qr-big-code">Scan to ask to join · Code {code}</p>
          <button type="button" className="qr-big-close" onClick={() => setShowing(false)}>
            Close
          </button>
        </div>,
        document.body,
      ) : null}
    </div>
  );
}
