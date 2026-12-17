// R5 (18 Dec 2026): save a PDF Porchbook made (the guest list, everyone's Serve forms). Inside the
// Porchbook app it goes to the phone's files; elsewhere the phone's share sheet, or a download.

export function savePdf(base64: string, filename: string) {
  const host = window as Window & { PorchApp?: { saveFile?: (name: string, data: string) => void } };
  if (typeof host.PorchApp?.saveFile === "function") {
    host.PorchApp.saveFile(filename, base64);
    return;
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  const file = new File([bytes], filename, { type: "application/pdf" });
  if (navigator.canShare?.({ files: [file] })) {
    // A cancelled share sheet is the member's choice, not a problem.
    void navigator.share({ files: [file], title: filename }).catch(() => undefined);
    return;
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 4000);
}
