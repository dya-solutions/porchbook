// R1 (16 Dec 2026, REBUILD-PLAN.md): the frame around every screen. It replaces the original frame
// (components/porch/frame.tsx). It:
// - draws the top bar, the menu bar, the screen area and the "Something new" note (bars.tsx, porch.css);
// - gets all its data through the shared data layer and keeps it live with the shared clock
//   (frame-data.ts), with no fetching or timers of its own;
// - catches a crashing screen (ScreenGuard) and shows kind words with Try again, and reports it;
// - shows the account steps (confirm email, join a church…) before the app, as before.
//
// Screens not rebuilt yet are shown through the "old-screen adapter" (the old style classes around them,
// and the quiet retry for their "Trying again…" notes), so they look and work exactly as before. Each
// later stage removes the adapter for its own screens; R9 removes it completely.

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { SIGNED_OUT_EVENT } from "@/lib/auth/connection";
import { signOut } from "@/lib/auth/client";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { phonePerson, setPhonePerson, setting } from "@/lib/data/phone";
import { refreshData, resetData } from "@/lib/data/store";
import { after, every } from "@/lib/data/live";
import { reportProblem } from "@/lib/data/problems";
import { canGoBack, toast, useOpenLayers } from "@/lib/porch/back-stack";
import { shown as featureShown } from "@/lib/porch/on-hold";
import { capturePlace, finishRestore, keepForReload, keepInMemory, onCall, placeToRestore, restoreDrafts, scroller } from "@/lib/porch/place";
import { claimForCalls, someoneRinging, useInCall } from "@/lib/calls/choice";
// Old parts still shown inside the new frame until their own stage (REBUILD-PLAN.md section 2).
import { W, WordsEditor } from "@/components/porch/words";
import { LiteOffer } from "@/components/porch/lite-bits";
import { JoinChurch, MissingDetails, VerifyEmail, WaitingToJoin, detailsSkipped } from "@/screens/sign-in/steps";
import { useAccount } from "@/screens/sign-in/account";
import { ActAsSheet, MinistryShell } from "@/screens/sign-in/acting";
import { BrandLoading } from "@/components/porch/brand-logo";
import { WakingNote } from "@/ui/waking-note";
import { useButtonSound } from "@/components/porch/button-sound";
import { MiniPlayer } from "@/components/porch/mini-player";
import { useMyFace } from "@/screens/people/people-data";
import { CallScreen } from "@/components/porch/call-screen";
import { CallLayer } from "@/screens/calls/call-layer";
import { RhemaStage, useRhemaPlay } from "@/components/porch/rhema";
import { FeedbackSheet } from "@/screens/tour/feedback";
import { Welcome } from "@/screens/sign-in/welcome";
import { MenuBar, NewVersionNote, TopBar } from "./bars";
import { latestBuild, seedOf, useManage, useNewVersion, usePlatform, useRemoved, useUnread } from "./frame-data";
import { useAppStart, useWarmForPerson } from "./app-start";
import { usePorchLook, usePorchLookKnown } from "./look";
import { isRebuilt, onMainTab, parentOf, REFRESH_EVENT, screenName } from "./nav";
import { parentPage, type ParentPage } from "./parent-page";
import { Bell } from "@/screens/porch/bell";
import { ScreenGuard } from "./problem";

/** Measures the top of the frame into --porch-head (old screens pin things just below it). */
function HeadMeasure({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const apply = () => document.documentElement.style.setProperty("--porch-head", `calc(${el.offsetHeight}px + var(--radio-strip, 0px))`);
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={ref} className="fr-head">
      {children}
    </div>
  );
}

/** True once the app has drawn its first page in this browser tab. */
let appHydrated = false;

/** Pages a confirmed account may open before it belongs to a church (the public side, Help, Start a porch). */
function openWithoutChurch(pathname: string, search: unknown) {
  return (
    pathname === "/start" ||
    pathname === "/platform" ||
    pathname === "/find" ||
    pathname.startsWith("/porch/") ||
    pathname.startsWith("/public/") ||
    (pathname === "/" && (search as { view?: string }).view === "public")
  );
}

export function AppFrame({ children, rail }: { children: ReactNode; rail?: ReactNode }) {
  const { user, isPending } = useCurrentUserState();
  const me = user?.id ?? "";

  // Everything kept on the phone is filed under the person signed in; a different person starts afresh.
  if (me && phonePerson() !== me) {
    if (phonePerson()) resetData();
    setPhonePerson(me);
  }

  // The very first draw in the browser must match what the server drew (the loading screen).
  const [hydrated, setHydrated] = useState(appHydrated);
  useEffect(() => {
    appHydrated = true;
    setHydrated(true);
  }, []);

  useAppStart();
  useWarmForPerson(me, seedOf(user));
  useButtonSound();

  const navigate = useNavigate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const search = useRouterState({ select: (state) => state.location.search });
  const inCall = useInCall();
  const unread = useUnread(user, pathname, inCall);
  const manage = useManage(me);
  const platform = usePlatform(me);
  const removed = useRemoved(user);
  const look = usePorchLook();
  const lookKnown = usePorchLookKnown();
  const face = useMyFace(me);
  const account = useAccount(user?.id);
  const openLayers = useOpenLayers();
  const rhema = useRhemaPlay();
  const [actSheet, setActSheet] = useState(false);
  const [detailsDone, setDetailsDone] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  // ---- A newer Porchbook: a quiet note (once per version), and a quiet reload at a calm moment ----
  const newBuild = useNewVersion();
  const [hiddenBuild, setHiddenBuild] = useState(() => setting.get("porch-build-hidden") ?? "");
  const calm = useRef<() => boolean>(() => true);
  calm.current = () => {
    const typing = document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement;
    return !inCall && !typing;
  };
  useEffect(() => {
    // Moving to another screen with a newer version waiting: take it now (never in a call or while typing).
    if (newBuild && calm.current()) window.location.reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);
  useEffect(() => {
    let hiddenAt = 0;
    const onShow = () => {
      if (document.hidden) {
        hiddenAt = Date.now();
        return;
      }
      if (newBuild && hiddenAt && Date.now() - hiddenAt > 30_000 && calm.current()) window.location.reload();
      hiddenAt = 0;
    };
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, [newBuild]);

  // ---- Signed out somewhere else (or the sign-in ended): back to the welcome screen, once ----
  useEffect(() => {
    const ended = () => {
      if (window.location.pathname !== "/") window.location.replace("/");
    };
    window.addEventListener(SIGNED_OUT_EVENT, ended);
    return () => window.removeEventListener(SIGNED_OUT_EVENT, ended);
  }, []);

  // ---- Old-screen adapter: a screen not rebuilt yet that says "Trying again…" is drawn afresh ----
  // (every 8 s, at most 4 times per screen; again when the connection comes back). Rebuilt screens
  // retry through the data layer instead. Removed in R9.
  useEffect(() => {
    let tries = 0;
    const stop = every("old-screen-retry", 8000, () => {
      if (tries >= 4) return;
      if (!document.querySelector(".fr-scroll")?.textContent?.includes("Trying again…")) return;
      tries += 1;
      setRefreshKey((key) => key + 1);
    }, { hidden: 0 });
    const back = () => {
      tries = 0;
    };
    window.addEventListener("online", back);
    return () => {
      stop();
      window.removeEventListener("online", back);
    };
  }, [pathname]);

  // ---- Refresh keeps your place ----
  useEffect(() => {
    const place = placeToRestore();
    if (!place) return;
    const cancel = [
      after("place:scroll", 900, () => {
        const box = scroller();
        if (box) box.scrollTop = place.scroll;
      }),
      after("place:drafts", 2200, () => {
        const box = scroller();
        if (box && Math.abs(box.scrollTop - place.scroll) > 40) box.scrollTop = place.scroll;
        restoreDrafts(place.drafts);
      }),
      after("place:done", 6000, finishRestore),
    ];
    return () => cancel.forEach((stop) => stop());
  }, [refreshKey]);

  async function refreshApp() {
    if (refreshing) return;
    if (onCall()) {
      toast("Refresh after your call");
      return;
    }
    setRefreshing(true);
    const live = await latestBuild();
    if (!live || live === __PORCH_BUILD__) {
      // Nothing new published: fresh data right here, nothing closes.
      keepInMemory(await capturePlace(false));
      await refreshData();
      setRefreshKey((key) => key + 1);
      window.dispatchEvent(new Event("porch-refresh"));
      after("refresh:done", 700, () => setRefreshing(false));
      return;
    }
    keepForReload(await capturePlace(false));
    try {
      if ("serviceWorker" in navigator) await Promise.all((await navigator.serviceWorker.getRegistrations()).map((reg) => reg.unregister()));
      if ("caches" in window) await Promise.all((await caches.keys()).map((key) => caches.delete(key)));
    } catch (error) {
      reportProblem("frame:refresh", error);
    }
    const url = new URL(window.location.href);
    url.searchParams.set("fresh", String(Date.now()));
    window.location.replace(url.toString());
  }
  const refreshRef = useRef(refreshApp);
  refreshRef.current = refreshApp;
  useEffect(() => {
    const run = () => void refreshRef.current();
    window.addEventListener(REFRESH_EVENT, run);
    return () => window.removeEventListener(REFRESH_EVENT, run);
  }, []);

  // ---- Calls (only where they're switched on) ----
  // R7: the current calls or the new ones (lib/calls/choice.ts). Someone ringing reaches an open
  // Porchbook at once through its phone alert, passed on by the service worker (sw.js).
  useEffect(() => {
    if (featureShown("calls") && user?.id) claimForCalls(user.id, user.displayName ?? "");
  }, [user?.id, user?.displayName]);
  useEffect(() => {
    if (!featureShown("calls") || !user?.id) return;
    const ring = (event: Event) => {
      const data = (event as MessageEvent).data as { type?: string } | undefined;
      if (event.type === "porch-ring" || data?.type === "porch-ring") someoneRinging();
    };
    const worker = "serviceWorker" in navigator ? navigator.serviceWorker : null;
    worker?.addEventListener("message", ring);
    window.addEventListener("porch-ring", ring);
    return () => {
      worker?.removeEventListener("message", ring);
      window.removeEventListener("porch-ring", ring);
    };
  }, [user?.id]);

  // ---- Before the app: loading, signed out, and the account steps ----
  if (!hydrated) return <BrandLoading />;
  if (isPending || !user) {
    // The server can't see the sign-in, so it draws the neutral loading screen (not the sign-up page).
    if (isPending || typeof window === "undefined") return <BrandLoading />;
    return <Welcome />;
  }
  if (account && !account.verified && pathname !== "/platform") return <VerifyEmail email={account.email} />;
  // Acting as a ministry, the whole app is the ministry's own screen (Help stays reachable).
  if (account?.acting && pathname !== "/faq" && pathname !== "/platform") {
    return <MinistryShell account={account} me={{ id: user.id, name: user.displayName ?? "", imageUrl: face ?? user.profileImageUrl ?? null }} />;
  }
  if ((look?.member === false || (account && !account.member)) && !openWithoutChurch(pathname, search)) {
    if (!account) return <BrandLoading />;
    if (account.waiting) return <WaitingToJoin account={account} />;
    return <JoinChurch account={account} />;
  }
  if (account?.member && account.missing.length && !detailsDone && !detailsSkipped()) {
    return <MissingDetails account={account} onDone={() => setDetailsDone(true)} />;
  }
  if (removed) {
    return (
      <main className="fr-alone">
        <h1>You are no longer on this porch.</h1>
        <button type="button" className="ui-btn is-quiet" onClick={() => void signOut().catch((error) => reportProblem("frame:sign-out", error))}>
          Sign out
        </button>
      </main>
    );
  }

  // ---- The frame ----
  const meCard = { id: user.id, name: user.displayName ?? "", imageUrl: face ?? user.profileImageUrl ?? null };
  const showBars = pathname !== "/call";
  // My porch has its own full-width layout; the others sit in a column
  // with an optional side panel on wide screens.
  const fullWidth = pathname === "/";
  const rebuilt = isRebuilt(pathname);
  const showBack = !onMainTab(pathname) || openLayers > 0;
  const goBack = () => {
    if (openLayers > 0 || canGoBack()) window.history.back();
    else if (parentPage()) {
      const page = parentPage() as ParentPage;
      void navigate({ to: page.to as never, params: page.params as never, search: page.search as never });
    } else {
      const to = parentOf(pathname);
      const where = pathname.startsWith("/public/") ? { room: "all", view: "public" } : to === "/" ? { room: "all" } : undefined;
      void navigate({ to: to as never, search: where as never });
    }
  };
  const bodyClass = [
    "fr-body",
    fullWidth ? "is-full" : "is-column",
    !fullWidth && pathname !== "/next" && rail ? "has-rail" : "",
    // R3: Chat's two panels use the whole width (up to 88rem) on a tablet or computer.
    pathname.startsWith("/messages") || pathname.startsWith("/groups/") ? "is-chat" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className="fr-shell" style={{ ["--book-dock" as string]: showBars ? "calc(4.25rem + env(safe-area-inset-bottom))" : "0px" }}>
      {featureShown("calls") ? (
        <>
          <CallScreen />
          <CallLayer />
        </>
      ) : null}
      <WakingNote />
      <HeadMeasure>
        {showBars ? (
          <TopBar
            look={look}
            churchName={account?.porchName || undefined}
            waiting={!lookKnown}
            subtitle={screenName(pathname, user.id)}
            me={meCard}
            bell={<Bell />}
            onSwitch={account?.ministries.length ? () => setActSheet(true) : undefined}
            onBack={showBack ? goBack : undefined}
          />
        ) : null}
        {actSheet && account ? <ActAsSheet account={account} me={meCard} churchName={account.porchName} onClose={() => setActSheet(false)} /> : null}
        <LiteOffer />
      </HeadMeasure>
      <div className={bodyClass}>
        <main className="fr-main">
          {/* Old-screen adapter: "pb pb-legacy" gives screens not rebuilt yet their old look. Rebuilt
              screens (R2 onwards) bring their own clean styles (porch.css) and lay themselves out. */}
          <div key={`${pathname}#${refreshKey}`} className={rebuilt ? "fr-scroll is-rebuilt" : "fr-scroll pb pb-legacy"}>
            <div className={fullWidth && !rebuilt ? "pb pb-column" : undefined}>
              <ScreenGuard place={pathname}>{children}</ScreenGuard>
              {pathname === "/calls" ? null : <FeedbackSheet />}
              <WordsEditor />
            </div>
          </div>
        </main>
        {!fullWidth && pathname !== "/next" && rail ? <aside className="fr-rail">{rail}</aside> : null}
      </div>
      <RhemaStage videoId={rhema.videoId} kind={rhema.kind} start={rhema.start} end={rhema.end} open={rhema.open} run={rhema.run} onClose={rhema.close} onEnded={rhema.markOver} />
      {newBuild && newBuild !== hiddenBuild ? (
        <NewVersionNote
          words={<W k="refresh.bubble">Something new on Porchbook · tap Refresh</W>}
          onRefresh={() => void refreshApp()}
          onClose={() => {
            setHiddenBuild(newBuild);
            setting.set("porch-build-hidden", newBuild);
          }}
        />
      ) : null}
      <MiniPlayer />
      {showBars ? (
        <MenuBar pathname={pathname} unread={unread} manage={Boolean(manage.access?.ok)} waiting={manage.waiting} platform={platform.owner} platformWaiting={platform.waiting} />
      ) : null}
    </div>
  );
}
