// 12 Dec 2026 (JT): help for book files that are too big. iLovePDF is only linked to (it opens in a
// new tab); Porchbook never sends anything there itself (outside-guard.server.ts, LINK_ONLY_HOSTS).
export const COMPRESS_URL = "https://www.ilovepdf.com/compress_pdf";

/** Always under a PDF upload button. */
export function CompressLine() {
  return (
    <span className="cph-line">
      <span>
        File too big?{" "}
        <a href={COMPRESS_URL} target="_blank" rel="noopener noreferrer" className="pb-link">
          Compress it free at iLovePDF ↗
        </a>
      </span>
      <small className="pb-quiet">iLovePDF is an outside service; use it only for files meant to be shared.</small>
    </span>
  );
}

/** When a PDF is refused for size: the message, and the same link as a button. */
export function CompressRefusal({ message, onClose }: { message: string; onClose?: () => void }) {
  return (
    <span className="cph-refused" role="alert">
      <span>{message}</span>
      <span className="cph-keys">
        <a href={COMPRESS_URL} target="_blank" rel="noopener noreferrer" className="pb-btn cph-btn">
          Compress it free, then upload again ↗
        </a>
        {onClose ? (
          <button type="button" className="pb-btn2 cph-btn" onClick={onClose}>
            OK
          </button>
        ) : null}
      </span>
      <small className="pb-quiet">iLovePDF is an outside service; use it only for files meant to be shared.</small>
    </span>
  );
}
