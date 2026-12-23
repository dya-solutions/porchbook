// R6 (18 Dec 2026): Manage → Public page, written fresh: the porch's photo (a wide picture, made small
// for phones before it's sent), then its description and public posts (PublicDesk, from R2).

import { useState } from "react";
import { ImageOff } from "lucide-react";
import { refreshData, setData } from "@/lib/data/store";
import { useData } from "@/lib/data/use-data";
import { managePhoto, setPorchPhoto, type ManageAccess } from "@/lib/porch/manage";
import { reportProblem } from "@/lib/data/problems";
import { act } from "@/ui/act";
import { Said } from "@/ui/parts";
import { useMe } from "@/screens/porch/porch-data";
import { PublicDesk } from "@/screens/porch/public";
import { freshenPublic } from "@/screens/porch/porch-data";
import { porchComments } from "@/lib/porch/public-comments";
import { MessageCircle } from "lucide-react";

/** 23 Dec 2026: comments on all of the porch's public posts, on or off (one post at a time is below). */
function CommentsSwitch({ porchId, porchName }: { porchId: number; porchName: string }) {
  const key = `manage:comments:${porchId}`;
  const setting = useData(key, () => porchComments({ data: { porchId } }), { what: "the comments setting" });
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState({ text: "", bad: false });
  const on = setting.data?.ok ? !setting.data.off : true;
  async function flip() {
    setBusy(true);
    setSaid({ text: "", bad: false });
    const result = await act("manage:comments", () => porchComments({ data: { porchId, off: on } }), "That didn't change. Try again.");
    setBusy(false);
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    setData(key, () => result);
    setSaid({ text: result.off ? "Comments are off on all its posts." : "Comments are on.", bad: false });
    await freshenPublic();
  }
  return (
    <div className="ui-card pp-card">
      <div className="pp-switch-row">
        <span className="pp-menu-icon" aria-hidden="true">
          <MessageCircle size={20} />
        </span>
        <span className="pp-menu-words">
          <span className="pp-setting-name">Comments on {porchName}&apos;s posts</span>
          <span className="pp-menu-hint">
            {on ? "Church members who follow it can comment. You can hide, delete or report any comment." : "Off: nobody can comment on its public posts. Old comments stay readable."}
          </span>
        </span>
        <button type="button" role="switch" aria-checked={on} aria-label={`Comments on ${porchName}'s posts`} className="pp-switch" disabled={busy || !setting.data?.ok} onClick={() => void flip()} />
      </div>
      {setting.data && !setting.data.ok ? <Said text={setting.data.error} bad /> : null}
      <Said text={said.text} bad={said.bad} />
    </div>
  );
}

export function PublicPart({ access }: { access: ManageAccess }) {
  const porch = access.porch!;
  const [description, setDescription] = useState(porch.description);
  return (
    <>
      <p className="pp-lead">
        What everyone sees on {porch.name}&apos;s public page, and posts for its followers. {porch.kind === "church" ? "Nothing private from inside the church is shown there." : ""}
      </p>
      <p className="ui-label pp-group">Photo</p>
      <PorchPhoto />
      <p className="ui-label pp-group">Comments</p>
      <CommentsSwitch porchId={porch.id} porchName={porch.name} />
      <p className="ui-label pp-group">Description and posts</p>
      <PublicDesk
        porchId={porch.id}
        porchName={porch.name}
        approved={porch.status === "approved"}
        description={description}
        country={porch.country}
        onDescription={(value) => {
          setDescription(value);
          void refreshData("manage:access");
        }}
        direct
      />
    </>
  );
}

/** A wide picture (like a cover), at most 1200 pixels across, kept under about 300 KB. */
async function shrink(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const picture = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("That photo couldn't be opened."));
      img.src = url;
    });
    const scale = Math.min(1, 1200 / picture.naturalWidth);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(picture.naturalWidth * scale);
    canvas.height = Math.round(picture.naturalHeight * scale);
    canvas.getContext("2d")?.drawImage(picture, 0, 0, canvas.width, canvas.height);
    let quality = 0.82;
    let data = canvas.toDataURL("image/jpeg", quality);
    while (data.length > 400_000 && quality > 0.45) {
      quality -= 0.08;
      data = canvas.toDataURL("image/jpeg", quality);
    }
    return data.slice(data.indexOf(",") + 1);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function PorchPhoto() {
  const me = useMe();
  const dataKey = `manage:photo:${me.id}`;
  const photo = useData(me.id ? dataKey : null, () => managePhoto(), { what: "the photo" });
  const url = photo.data?.photoUrl ?? "";
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState({ text: "", bad: false });

  async function choose(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setSaid({ text: "", bad: false });
    let image = "";
    try {
      image = await shrink(file);
    } catch (error) {
      reportProblem("manage:photo-shrink", error);
      setBusy(false);
      return setSaid({ text: "That photo couldn't be opened. Try another.", bad: true });
    }
    const result = await act("manage:photo", () => setPorchPhoto({ data: { image } }), "The photo didn't save. Try again.");
    setBusy(false);
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    setData(dataKey, () => ({ photoUrl: result.photoUrl }));
    setSaid({ text: "Photo saved.", bad: false });
  }

  async function remove() {
    setBusy(true);
    setSaid({ text: "", bad: false });
    const result = await act("manage:photo-remove", () => setPorchPhoto({ data: { remove: true } }), "That didn't go through. Try again.");
    setBusy(false);
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    setData(dataKey, () => ({ photoUrl: "" }));
    setSaid({ text: "Photo removed.", bad: false });
  }

  return (
    <div className="ui-card mg-photo">
      {url ? (
        <img src={url} alt="" className="mg-photo-img" />
      ) : (
        <div className="mg-photo-empty">
          <ImageOff size={26} aria-hidden="true" />
          <span>No photo yet</span>
        </div>
      )}
      <div className="tr-actions mg-photo-row">
        <label className="ui-btn is-quiet">
          {busy ? "Saving…" : url ? "Change photo" : "Add a photo"}
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            disabled={busy}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              void choose(file);
            }}
          />
        </label>
        {url ? (
          <button type="button" className="pp-link" disabled={busy} onClick={() => void remove()}>
            Remove
          </button>
        ) : null}
      </div>
      <Said text={said.text} bad={said.bad} />
    </div>
  );
}
