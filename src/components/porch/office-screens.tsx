// Stage 4b: the Offices tab in the new design (design-reference/Offices.dc.html and Office.dc.html).
// Each church makes its own offices: its admins create, rename and remove them, choose each
// office's head and choose what each office offers. Phaneroo starts with its 8 offices.
import {
  statusName,
  type PrayerStatus,
} from "@/lib/porch/offices";
import { PbIcon } from "@/components/porch/pb-shell";





/** Sent, Confirmed or Answered. */
export function StatusTag({ status }: { status: PrayerStatus }) {
  return <span className={`pb-tag ${status === "open" ? "is-quiet" : "is-green"}`}>{statusName(status)}</span>;
}







export { PbIcon };

