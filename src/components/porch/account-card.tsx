// "Your account", on your own profile (moved unchanged out of the old frame in R1, 16 Dec 2026).
// To be rebuilt with People and profiles in R5 (REBUILD-PLAN.md).
import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { CircleHelp, Landmark, MessageCircle, Share2, Users, Bell, AudioLines, RefreshCw } from "lucide-react";
import { OPEN_KEEP, inPorchApp } from "@/components/porch/keep-running";
import { LiteRow } from "@/components/porch/lite-bits";
import { LookModeChoice, PbIcon, usePorchLook } from "@/components/porch/pb-shell";
import { playSignOutSound } from "@/lib/porch/button-sound-play";
import { signOut } from "@/lib/auth/client";
import type { AppUser } from "@/lib/auth/use-current-user";
import { alertPermission, enableAlerts } from "@/lib/porch/alerts";
import { REFRESH_EVENT } from "@/frame/nav";

/**
 * "Your account", on your own profile (Stage 4a). The top bar's picture now opens your profile,
 * so everything that was in the old account menu (and the old bottom bar's Invite and Refresh) lives here.
 */
export function AccountCard({ user }: { user: AppUser }) {
  const [alerts, setAlerts] = useState<NotificationPermission | "unsupported">("unsupported");
  const [alertNote, setAlertNote] = useState("");
  const [leaving, setLeaving] = useState(false);
  const accountLook = usePorchLook();
  const seed = { displayName: user.displayName ?? "", email: user.primaryEmail ?? null, imageUrl: user.profileImageUrl ?? null };
  useEffect(() => {
    setAlerts(alertPermission());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id]);
    // 9 Dec 2026: Your account is only about you. Running the porch is in Manage (the bottom bar).
    return (
      <section className="pb">
        <h2 className="pb-ttl" style={{ fontSize: 20, margin: "8px 4px 8px" }}>
          Your account
        </h2>
        <p className="ofc-sec" style={{ margin: "4px 4px 6px" }}>You</p>
        <div className="pb-card pb-account">
          <Link to="/my-details">
            <Users className="size-5" aria-hidden="true" />
            My details
            <small>Name, phone, city, username</small>
          </Link>
          {alerts === "unsupported" ? null : (
            <button
              type="button"
              onClick={() => {
                setAlertNote("");
                void enableAlerts(seed).then((result) => {
                  setAlerts(alertPermission());
                  if (!result.ok) setAlertNote(result.error);
                });
              }}
            >
              <Bell className="size-5" aria-hidden="true" />
              Alerts
              <small>{alerts === "granted" ? "On" : "Off · tap to turn on"}</small>
            </button>
          )}
          {alertNote ? <p style={{ padding: "0 16px 10px", fontSize: 13, color: "var(--pb-quiet)" }}>{alertNote}</p> : null}
        </div>
        <div className="pb-card" style={{ marginTop: 12, padding: "4px 0" }}>
          <LookModeChoice />
          <LiteRow />
        </div>
        <p className="ofc-sec" style={{ margin: "16px 4px 6px" }}>Porchbook</p>
        <div className="pb-card pb-account">
          <Link to="/invite">
            <Share2 className="size-5" aria-hidden="true" />
            Invite someone
            <small>Your church's code and link</small>
          </Link>
          <button type="button" onClick={() => window.dispatchEvent(new CustomEvent("porch-trouble", { detail: "__choose" }))}>
            <MessageCircle className="size-5" aria-hidden="true" />
            Feedback
            <small>Tell your church what could be better</small>
          </button>
          <Link to="/faq">
            <CircleHelp className="size-5" aria-hidden="true" />
            Help and FAQ
            <small>Short answers about Porchbook</small>
          </Link>
          <Link to="/presence">
            <PbIcon name="eye" size={20} />
            Who is on the porch
            <small>Who's here now</small>
          </Link>
          <Link to="/start">
            <Landmark className="size-5" aria-hidden="true" />
            Start a porch
            <small>A church or a ministry porch</small>
          </Link>
          {accountLook?.owner ? (
            <Link to={"/platform" as never}>
              <Landmark className="size-5" aria-hidden="true" />
              Platform
              <small>Approve porches, Lead admins, owner tools</small>
            </Link>
          ) : null}
          <button type="button" onClick={() => window.dispatchEvent(new Event(REFRESH_EVENT))}>
            <RefreshCw className="size-5" aria-hidden="true" />
            Refresh Porchbook
            <small>If something looks out of date</small>
          </button>
          {inPorchApp() ? (
            <button type="button" onClick={() => window.dispatchEvent(new Event(OPEN_KEEP))}>
              <AudioLines className="size-5" aria-hidden="true" />
              Keep Porchbook running
            </button>
          ) : null}
        </div>
        <div className="pb-card pb-account" style={{ marginTop: 16 }}>
          {accountLook?.member ? (
            <Link to="/my-details" hash="leave" className="pb-account-danger">
              <Users className="size-5" aria-hidden="true" />
              Leave this church
              <small>Your posts stay; your details go</small>
            </Link>
          ) : null}
          <button
            type="button"
            disabled={leaving}
            onClick={() => {
              setLeaving(true);
              void playSignOutSound();
              void signOut().catch(() => setLeaving(false));
            }}
          >
            {leaving ? "Signing out…" : "Sign out"}
          </button>
        </div>
      </section>
    );
}
