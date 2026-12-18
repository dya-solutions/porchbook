// R6 (18 Dec 2026): Invite, written fresh (its own page /invite, and Manage → Invite): the church's
// code and link, Copy, the phone's own Share, WhatsApp and SMS; for admins the join QR code (show it big
// to scan from the back of a room, download it for printing) and Reset the code (asks first).

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { refreshData, setData } from "@/lib/data/store";
import { useData } from "@/lib/data/use-data";
import { reportProblem } from "@/lib/data/problems";
import { myInvite, resetInvite } from "@/lib/porch/porch-join";
import { joinQrPng, joinQrSvg } from "@/lib/porch/join-qr";
import { useBackLayer } from "@/lib/porch/back-stack";
import { act } from "@/ui/act";
import { CardShapes, Loaded, Said } from "@/ui/parts";
import { copyWords, shareWords } from "@/ui/share";
import { useMe } from "@/screens/porch/porch-data";

type Invite = Awaited<ReturnType<typeof myInvite>>;

export function InviteCard({ inManage = false }: { inManage?: boolean }) {
  const me = useMe();
  const dataKey = `invite:${me.id}`;
  const invite = useData(me.id ? dataKey : null, () => myInvite(), { phone: true, what: "your invite" });
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);
  return (
    <div className={inManage ? "mg-invite" : "pp-column mg-invite"}>
      {inManage ? null : <h1 className="pp-h1">Invite</h1>}
      <Loaded state={invite} shapes={<CardShapes count={2} label="Opening your invite" />}>
        {(data) => <InviteBody data={data} origin={origin} dataKey={dataKey} />}
      </Loaded>
    </div>
  );
}

function InviteBody({ data, origin, dataKey }: { data: Invite; origin: string; dataKey: string }) {
  const church = data.ok && data.code ? data : null;
  const link = church ? `${origin}/join/${church.code}` : origin;
  const message = church ? `Join ${church.name} on Porchbook. Our invite code is ${church.code}.\n\n${link}` : `Join me on Porchbook.\n\n${link}`;
  const [copied, setCopied] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [said, setSaid] = useState({ text: "", bad: false });

  async function copy() {
    if (await copyWords(link)) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } else setSaid({ text: "Couldn't copy. Press and hold the link to copy it.", bad: true });
  }
  async function share() {
    const how = await shareWords(message, "Join on Porchbook");
    if (how === "copied") setSaid({ text: "Copied the invite. Paste it into any message.", bad: false });
    if (how === "failed") setSaid({ text: "Couldn't share from here. Copy the link instead.", bad: true });
  }
  async function reset() {
    setConfirm(false);
    const result = await act("invite:reset", () => resetInvite(), "That didn't go through. Try again.");
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    setData<Invite>(dataKey, (old) => (old && old.ok ? { ...old, code: result.code } : old!));
    void refreshData("invite:");
    setSaid({ text: "New code made. The old code and link no longer work.", bad: false });
  }

  const text = encodeURIComponent(message);
  return (
    <>
      <p className="pp-lead">{church ? `New people join ${church.name} with this code or link.` : "Send Porchbook to someone as a message."}</p>
      <div className="ui-card pp-card">
        {church ? (
          <>
            <span className="ui-label">Invite code</span>
            <p className="mg-code">{church.code}</p>
          </>
        ) : null}
        <span className="ui-label">Invite link</span>
        <p className="pp-words mg-link">{link || "Preparing the link…"}</p>
        <span className="tr-actions">
          <button type="button" className="ui-btn" disabled={!link} onClick={() => void share()}>
            Share
          </button>
          <button type="button" className="ui-btn is-quiet" disabled={!link} aria-live="polite" onClick={() => void copy()}>
            {copied ? "Copied" : "Copy invite link"}
          </button>
          <a className="ui-btn is-quiet" href={link ? `https://wa.me/?text=${text}` : undefined} target="_blank" rel="noopener noreferrer">
            WhatsApp
          </a>
          <a className="ui-btn is-quiet" href={link ? `sms:?body=${text}` : undefined}>
            SMS
          </a>
        </span>
        {church?.admin ? (
          confirm ? (
            <div className="of-confirm" role="alert">
              Make a new code? The old code and link stop working.
              <span className="tr-actions">
                <button type="button" className="ui-btn is-danger" onClick={() => void reset()}>
                  Yes, new code
                </button>
                <button type="button" className="ui-btn is-quiet" onClick={() => setConfirm(false)}>
                  Keep this code
                </button>
              </span>
            </div>
          ) : (
            <button type="button" className="pp-link mg-reset" onClick={() => setConfirm(true)}>
              Reset the code
            </button>
          )
        ) : null}
        <Said text={said.text} bad={said.bad} />
      </div>
      {church?.admin && link ? <JoinQr link={link} churchName={church.name} code={church.code} /> : null}
    </>
  );
}

const fileName = (churchName: string) => churchName.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "porch";

function saveHref(href: string, name: string) {
  const a = document.createElement("a");
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** The join QR card: it holds the invite link, so any phone camera opens it. Made here, no outside service. */
function JoinQr({ link, churchName, code }: { link: string; churchName: string; code: string }) {
  const card = useMemo(() => joinQrSvg(link, churchName).svg, [link, churchName]);
  const [big, setBig] = useState(false);
  const [said, setSaid] = useState({ text: "", bad: false });
  async function download() {
    setSaid({ text: "", bad: false });
    try {
      saveHref(await joinQrPng(link, churchName), `${fileName(churchName)}-join-QR.png`);
      setSaid({ text: "Saved as a large picture, ready to print or share.", bad: false });
    } catch (error) {
      reportProblem("invite:qr-png", error);
      setSaid({ text: "Couldn't make the picture. Try again.", bad: true });
    }
  }
  function downloadSvg() {
    const url = URL.createObjectURL(new Blob([card], { type: "image/svg+xml" }));
    saveHref(url, `${fileName(churchName)}-join-QR.svg`);
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    setSaid({ text: "Saved as an SVG, for printers and designers.", bad: false });
  }
  return (
    <div className="ui-card pp-card mg-qr">
      <span className="ui-label">QR code</span>
      <div className="mg-qr-card" dangerouslySetInnerHTML={{ __html: card }} />
      <p className="pp-hint mg-qr-words">People scan it with their phone camera. New people make an account first; then they go straight to the join form.</p>
      <span className="tr-actions">
        <button type="button" className="ui-btn" onClick={() => setBig(true)}>
          Show it big
        </button>
        <button type="button" className="ui-btn is-quiet" onClick={() => void download()}>
          Download for printing
        </button>
        <button type="button" className="pp-link" onClick={downloadSvg}>
          Download as SVG
        </button>
      </span>
      <Said text={said.text} bad={said.bad} />
      {big ? <BigQr card={card} churchName={churchName} code={code} onClose={() => setBig(false)} /> : null}
    </div>
  );
}

/** The QR on plain white, as big as the screen allows, to scan from the back of a room. */
function BigQr({ card, churchName, code, onClose }: { card: string; churchName: string; code: string; onClose: () => void }) {
  useBackLayer(true, onClose, "invite:qr");
  useEffect(() => {
    const key = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  return createPortal(
    <div className="mg-qr-big" role="dialog" aria-modal="true" aria-label={`QR code to join ${churchName}`} onClick={onClose}>
      <div className="mg-qr-card is-big" dangerouslySetInnerHTML={{ __html: card }} />
      <p className="mg-qr-big-code">
        Scan to ask to join · Code <span className="mg-nowrap">{code}</span>
      </p>
      <button type="button" className="ui-btn mg-qr-close" onClick={onClose}>
        Close
      </button>
    </div>,
    document.body,
  );
}
