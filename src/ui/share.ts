// R4 (17 Dec 2026): share words with the phone's share sheet, or copy them where there's none.
import { reportProblem } from "@/lib/data/problems";

export async function shareWords(text: string, title = "Porchbook"): Promise<"shared" | "copied" | "failed"> {
  if (typeof navigator !== "undefined" && navigator.share) {
    try {
      await navigator.share({ title, text });
      return "shared";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "shared"; // they closed the share sheet
    }
  }
  return (await copyWords(text)) ? "copied" : "failed";
}

export async function copyWords(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (error) {
    reportProblem("share:copy", error);
    return false;
  }
}
