// R5 (18 Dec 2026): Feedback, written fresh as one panel over any page (the Tour's Feedback door, Your
// account, and "This didn't work" under a problem open it).
// - Choose: report a problem, or tell us what you enjoy most.
// - A problem: which page, what went wrong on it, a small picture of the page (not of a private chat
//   unless ticked), and what happened. Porchbook's own tip first when there is one; a mistyped report
//   asks "Did you type that right?". Then it goes to the church's team.
// - When the team has handled a report, a thank-you shows once.

import { useEffect, useState } from "react";
import { useRouterState } from "@tanstack/react-router";
import { Heart, Wrench } from "lucide-react";
import { W, useWord } from "@/components/porch/words";
import { useData } from "@/lib/data/use-data";
import { setData } from "@/lib/data/store";
import { myThanks, seenThanks, sendTrouble } from "@/lib/porch/trouble";
import { act } from "@/ui/act";
import { Said } from "@/ui/parts";
import { Sheet } from "@/ui/sheet";
import { useMe } from "@/screens/porch/porch-data";
import { inEnglish, looksMistyped, pageName, pictureOfPage, privatePage, tipFor } from "./feedback-words";

const OPEN = "porch-trouble";
const CLOSE = "porch-trouble-close";

type Kind = "choose" | "praise" | "problem";

/** Open Feedback: "choose", "praise", "problem", or the words of a problem shown on the page. */
export function openFeedback(detail: Kind | string = "choose") {
  window.dispatchEvent(new CustomEvent(OPEN, { detail: detail === "problem" ? "__problem" : detail === "praise" ? "__praise" : detail === "choose" ? "__choose" : detail }));
}

export function closeFeedback() {
  window.dispatchEvent(new Event(CLOSE));
}

/** Under a problem an action shows: the words, and "This didn't work" (opens Feedback with them). */
export function Fault({ text }: { text: string }) {
  if (!text) return null;
  return (
    <div className="tr-fault">
      <p data-fault="" className="ui-said is-bad" role="alert">
        {text}
      </p>
      <button type="button" className="tr-fault-key" onClick={() => openFeedback(text)}>
        This didn&apos;t work
      </button>
    </div>
  );
}

type Step = "choose" | "praise" | "praised" | "write" | "tip" | "check" | "answer" | "passed" | "helped";

export function FeedbackSheet() {
  const path = useRouterState({ select: (state) => state.location.pathname });
  const me = useMe();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>("write");
  const [shown, setShown] = useState("");
  const [tip, setTip] = useState("");
  const [words, setWords] = useState("");
  const [picture, setPicture] = useState("");
  const [withPicture, setWithPicture] = useState(true);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const whatHint = useWord("feedback.what-hint", "What happened?");

  useEffect(() => {
    const onOpen = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      const wish = detail === "__choose" || detail === "__praise" || detail === "__problem" ? detail : "";
      // What the page itself says went wrong (every problem shown with "This didn't work").
      const faults = Array.from(document.querySelectorAll("[data-fault]"))
        .map((node) => node.textContent?.trim() ?? "")
        .filter(Boolean);
      const text = typeof detail === "string" && detail && !wish ? detail : faults.join(" · ");
      setShown(text);
      const known = wish === "__praise" ? "" : tipFor(text);
      setTip(known);
      setWords("");
      setSaid("");
      setStep(wish === "__praise" ? "praise" : wish === "__choose" && !text ? "choose" : known ? "tip" : "write");
      setWithPicture(!privatePage(window.location.pathname));
      setPicture("");
      setOpen(true);
      void pictureOfPage().then(setPicture);
    };
    const onClose = () => setOpen(false);
    window.addEventListener(OPEN, onOpen);
    window.addEventListener(CLOSE, onClose);
    return () => {
      window.removeEventListener(OPEN, onOpen);
      window.removeEventListener(CLOSE, onClose);
    };
  }, []);

  async function send(kind: "urgent" | "unclear" | "local" | "praise") {
    setBusy(true);
    setSaid("");
    const result = await act(
      "feedback:send",
      () =>
        sendTrouble({
          data: { ...me.seed, page: `${pageName(path)} ${path}`, words, shown: kind === "praise" ? "" : shown, picture: kind === "praise" || !withPicture ? "" : picture, kind },
        }),
      "Couldn't send it just now. Try again.",
    );
    setBusy(false);
    if (!result.ok) {
      setSaid(result.error);
      setStep(kind === "praise" ? "praise" : "write");
      return;
    }
    setStep(kind === "praise" ? "praised" : "passed");
  }

  function sendProblem() {
    if (!words.trim()) return setSaid("Write what happened.");
    setSaid("");
    if (looksMistyped(words)) return setStep("check");
    confirmed();
  }

  function confirmed() {
    if (!inEnglish(words)) return void send("local");
    const known = tipFor(shown) || tipFor(words);
    if (known) {
      setTip(known);
      return setStep("answer");
    }
    void send("unclear");
  }

  const close = () => setOpen(false);
  const title = step === "praise" ? "What do you enjoy most?" : step === "tip" ? "Try this first" : "Feedback";

  return (
    <>
      <Sheet open={open} onClose={close} title={title} tag="feedback">
        <div className="tr-feedback">
          {step === "choose" ? (
            <div className="tr-choices">
              <button type="button" className="tr-choice" onClick={() => setStep("write")}>
                <Wrench size={22} aria-hidden="true" />
                Report a problem
              </button>
              <button type="button" className="tr-choice is-praise" onClick={() => setStep("praise")}>
                <Heart size={22} aria-hidden="true" />
                Tell us what you enjoy most
              </button>
            </div>
          ) : step === "praise" ? (
            <>
              <textarea className="ui-field" rows={4} maxLength={1000} value={words} placeholder="Tell us what you enjoy most on Porchbook…" onChange={(event) => setWords(event.target.value)} />
              <Said text={said} bad />
              <div className="tr-actions">
                <button type="button" className="ui-btn" disabled={busy || !words.trim()} onClick={() => void send("praise")}>
                  {busy ? "Sending…" : "Send"}
                </button>
                <button type="button" className="ui-btn is-quiet" onClick={close}>
                  Cancel
                </button>
              </div>
            </>
          ) : step === "tip" ? (
            <>
              <p className="tr-words">{tip}</p>
              <div className="tr-actions">
                <button type="button" className="ui-btn" onClick={() => setStep("write")}>
                  That didn&apos;t help
                </button>
                <button type="button" className="ui-btn is-quiet" onClick={close}>
                  Close
                </button>
              </div>
            </>
          ) : step === "write" ? (
            <>
              <p className="tr-page">{pageName(path)}</p>
              {shown ? <p className="ui-said is-bad">{shown}</p> : null}
              {picture && withPicture ? <img src={picture} alt="A small picture of this page" className="tr-picture" /> : null}
              {privatePage(path) ? (
                <label className="tr-tick">
                  <input type="checkbox" checked={withPicture} onChange={(event) => setWithPicture(event.target.checked)} />
                  <W k="feedback.picture">Send a picture of this page</W>
                </label>
              ) : null}
              <textarea className="ui-field" rows={4} maxLength={1000} value={words} placeholder={whatHint} onChange={(event) => setWords(event.target.value)} />
              <Said text={said} bad />
              <div className="tr-actions">
                <button type="button" className="ui-btn" disabled={busy} onClick={sendProblem}>
                  {busy ? "Sending…" : "Send"}
                </button>
                <button type="button" className="ui-btn is-quiet" onClick={close}>
                  Cancel
                </button>
              </div>
            </>
          ) : step === "check" ? (
            <Speaker>
              <p className="tr-words tr-quote">You wrote: {words}</p>
              <p className="tr-words">Did you type that right?</p>
              <div className="tr-actions">
                <button type="button" className="ui-btn" disabled={busy} onClick={confirmed}>
                  Yes
                </button>
                <button
                  type="button"
                  className="ui-btn is-quiet"
                  onClick={() => {
                    setWords("");
                    setStep("write");
                  }}
                >
                  No
                </button>
              </div>
            </Speaker>
          ) : step === "answer" ? (
            <Speaker>
              <p className="tr-words">{tip}</p>
              <div className="tr-actions">
                <button type="button" className="ui-btn" disabled={busy} onClick={() => setStep("helped")}>
                  That helped
                </button>
                <button type="button" className="ui-btn is-quiet" disabled={busy} onClick={() => void send("urgent")}>
                  {busy ? "Sending…" : "Still stuck"}
                </button>
              </div>
              <Said text={said} bad />
            </Speaker>
          ) : (
            <Speaker>
              <p className="tr-words">
                {step === "praised" ? (
                  "Thank you! That made our day. I'll pass it to the team."
                ) : step === "helped" ? (
                  <W k="feedback.helped">Glad I was of help.</W>
                ) : (
                  <W k="feedback.passed">I will pass this to the team.</W>
                )}
              </p>
              <button type="button" className="ui-btn is-quiet" onClick={close}>
                Close
              </button>
            </Speaker>
          )}
        </div>
      </Sheet>
      {me.id ? <Thanks me={me.id} hidden={open} /> : null}
    </>
  );
}

function Speaker({ children }: { children: React.ReactNode }) {
  return (
    <div className="tr-speaker">
      <img src="/app-icon-180.png?v=6" alt="" className="tr-speaker-face" draggable={false} />
      <div className="tr-speaker-words">{children}</div>
    </div>
  );
}

/** When the team has handled my report: a thank-you, shown once. */
function Thanks({ me, hidden }: { me: string; hidden: boolean }) {
  const key = `tour:thanks:${me}`;
  const thanks = useData(key, () => myThanks(), { fresh: 10 * 60_000, what: "your feedback replies" });
  const notes = thanks.data?.notes ?? [];
  const [said, setSaid] = useState("");
  async function done() {
    const ids = notes.map((note) => note.id);
    setData(key, () => ({ notes: [] }));
    const result = await act("feedback:seen", () => seenThanks({ data: { ids } }).then(() => ({ ok: true as const })), "");
    if (!result.ok && result.error) setSaid(result.error);
  }
  return (
    <Sheet open={notes.length > 0 && !hidden} onClose={() => void done()} title="Thank you" tag="feedback:thanks">
      <Speaker>
        {notes.map((note) => (
          <div key={note.id} className="tr-thanks">
            <p className="tr-words">{note.text}</p>
            <p className="tr-quote">You wrote: {note.words}</p>
          </div>
        ))}
        <Said text={said} bad />
        <button type="button" className="ui-btn is-quiet" onClick={() => void done()}>
          Close
        </button>
      </Speaker>
    </Sheet>
  );
}
