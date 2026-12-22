// R9 (22 Dec 2026): an invite link, or a scanned invite QR code (N6). /join/CODE keeps the code on this
// phone, then opens the app: someone new sees "You're invited", makes an account, confirms the email and
// lands on the join form; someone signed in with no church goes straight to the join form. Someone
// already in a church is told so (one church each), and the code isn't kept.
import { useSyncExternalStore } from "react";
import { Link, Navigate } from "@tanstack/react-router";
import { accountState } from "@/lib/porch/membership";
import { cleanCode } from "@/lib/porch/porch-join";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { useData } from "@/lib/data/use-data";
import { keepJoinCode } from "@/screens/sign-in/join-code";
import { BrandLoading } from "@/ui/brand-logo";
import { HelpPage } from "./help-page";

/** False while the server draws the page and during the phone's first drawing, so both match. */
function useOnPhone() {
  return useSyncExternalStore(
    () => () => undefined,
    () => true,
    () => false,
  );
}

export function JoinLink({ code }: { code: string }) {
  const onPhone = useOnPhone();
  const { user, isPending } = useCurrentUserState();
  const me = useData(
    user ? `account:${user.id}` : null,
    () => accountState({ data: { displayName: user?.displayName ?? "", email: user?.primaryEmail ?? null } }),
    { fresh: 60_000, what: "your account" },
  );
  // The server can't know who is signed in on this phone: it (and the first drawing) shows the loading logo.
  if (!onPhone || isPending || (user && !me.data && !me.problem)) return <BrandLoading />;
  // Signed out, not in a church yet, or the check couldn't be made: keep the code and go on. The join
  // form checks membership again on the server, so nothing is decided on the phone alone.
  if (!user || !me.data?.member) {
    keepJoinCode(cleanCode(code));
    return <Navigate to="/" search={{ room: "all" } as never} />;
  }
  keepJoinCode("");
  return (
    <HelpPage title="You're already in a church" back={false}>
      <p className="hp-lead">
        You're a member of <strong>{me.data.porchName}</strong>. A person belongs to one church, so this invite can't be used while you're there. To join another
        church, leave yours first under Your account → My details → Leave this church.
      </p>
      <Link to="/" search={{ room: "all" } as never} className="ui-btn hp-wide">
        Open my porch
      </Link>
    </HelpPage>
  );
}
