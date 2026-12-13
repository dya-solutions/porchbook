let hear: HTMLAudioElement | null = null;

export function primeCallAudio() {
  if (typeof document === "undefined") return;
  if (!hear) {
    hear = document.createElement("audio");
    hear.autoplay = true;
    hear.setAttribute("playsinline", "true");
    hear.setAttribute("webkit-playsinline", "true");
    document.body.appendChild(hear);
  }
  void hear.play().catch(() => undefined);
}


