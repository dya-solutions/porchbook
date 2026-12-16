// R2 (16 Dec 2026): getting a photo ready to post. It's made small enough to send (the server takes up
// to 2 MB), and given its picture mark: a 16-letter fingerprint the server compares, so nobody can post
// a picture someone else already posted as their own (api.ts createPost, samePicture).

export type ReadyPhoto = { data: string; mime: "image/webp" | "image/jpeg"; mark: string };

/** The picture mark: brightness steps across a 9 x 8 copy of the picture, as 16 hex letters. */
function pictureMark(img: HTMLImageElement): string {
  const canvas = document.createElement("canvas");
  canvas.width = 9;
  canvas.height = 8;
  const pen = canvas.getContext("2d", { willReadFrequently: true });
  if (!pen) return "";
  pen.drawImage(img, 0, 0, 9, 8);
  const pixels = pen.getImageData(0, 0, 9, 8).data;
  const light = (at: number) => pixels[at] * 0.3 + pixels[at + 1] * 0.59 + pixels[at + 2] * 0.11;
  let bits = "";
  for (let y = 0; y < 8; y += 1) {
    for (let x = 0; x < 8; x += 1) {
      const at = (y * 9 + x) * 4;
      bits += light(at) > light(at + 4) ? "1" : "0";
    }
  }
  let mark = "";
  for (let at = 0; at < 64; at += 4) mark += Number.parseInt(bits.slice(at, at + 4), 2).toString(16);
  return mark;
}

function drawn(img: HTMLImageElement, longest: number, quality: number): string {
  const scale = Math.min(1, longest / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  const pen = canvas.getContext("2d");
  if (!pen) return "";
  pen.drawImage(img, 0, 0, canvas.width, canvas.height);
  const webp = canvas.toDataURL("image/webp", quality);
  return webp.startsWith("data:image/webp") ? webp : canvas.toDataURL("image/jpeg", quality);
}

function opened(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("That photo couldn't be opened."));
    };
    img.src = url;
  });
}

/** Ready to post, or words saying why not. */
export async function readyPhoto(file: File): Promise<ReadyPhoto | { error: string }> {
  let img: HTMLImageElement;
  try {
    img = await opened(file);
  } catch {
    return { error: "That photo couldn't be opened. Try another one." };
  }
  const mark = pictureMark(img);
  if (mark.length !== 16) return { error: "That photo couldn't be read. Try another one." };
  for (const [longest, quality] of [
    [4096, 0.92],
    [4096, 0.86],
    [3200, 0.9],
    [2400, 0.88],
    [1600, 0.86],
  ] as const) {
    const data = drawn(img, longest, quality);
    if (data.startsWith("data:image/") && data.length - data.indexOf(",") - 1 < 2_800_000) {
      return { data, mime: data.startsWith("data:image/webp") ? "image/webp" : "image/jpeg", mark };
    }
  }
  return { error: "That photo is too big. Try a smaller one." };
}
