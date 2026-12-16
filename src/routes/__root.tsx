import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { useEffect } from "react";

/** The page stays hidden until it has its newest look (saved covers, keys, shelf), then fades in, so old looks never flash. */
function Unveil() {
  useEffect(() => {
    let frame = 0;
    const timer = window.setTimeout(() => {
      frame = window.requestAnimationFrame(() => document.documentElement.classList.remove("porch-booting"));
    }, 180);
    return () => {
      window.clearTimeout(timer);
      window.cancelAnimationFrame(frame);
    };
  }, []);
  return null;
}
import { AuthProvider } from "@/lib/auth/provider";
import { PrayerBed } from "@/components/porch/prayer";
import appCss from "../styles.css?url";
import utilCss from "../tailwind-utilities.css?url";
import pbCss from "../pb.css?url";
import porchCss from "../porch.css?url";
// 13 Dec 2026 (speed): the three style files load once, from the links in head() below. Importing them
// here as well made every first visit download them twice (once more inside the scripts' own style file).

const APP_NAME = "Porchbook";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: APP_NAME },
      {
        name: "description",
        content: "Welcome to Porchbook. A community of communion with other believers in the Lord Jesus Christ.",
      },
      { name: "theme-color", content: "#576C31" },
      { name: "color-scheme", content: "light dark" },
      // The private test site asks search engines not to list it (VITE_PORCH_NOINDEX=1 on Vercel).
      ...(import.meta.env.VITE_PORCH_NOINDEX === "1" ? [{ name: "robots", content: "noindex, nofollow" }] : []),
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "stylesheet", href: utilCss },
      { rel: "stylesheet", href: pbCss },
      // R1 (16 Dec 2026): the clean styles (REBUILD-PLAN.md); last, so they win.
      { rel: "stylesheet", href: porchCss },
      // Stage 4e + brand sweep (8 Dec 2026): the Porchbook app icon (brand/) at every size a browser asks for.
      { rel: "icon", href: "/favicon.ico?v=6", sizes: "48x48" },
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg?v=6" },
      { rel: "icon", type: "image/png", sizes: "32x32", href: "/app-icon-32.png?v=6" },
      { rel: "icon", type: "image/png", sizes: "16x16", href: "/app-icon-16.png?v=6" },
      { rel: "manifest", href: "/__grok/manifest.webmanifest" },
      { rel: "apple-touch-icon", href: "/app-icon-180.png?v=6" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      // 13 Dec 2026: no early connections to YouTube on every open (they slowed the first screen on phone data).
    ],
  }),
  component: () => (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Brand sweep (8 Dec 2026): the old look choices saved on a phone (glass top, green post box, green
            buttons, leather bars) and the old custom hide/door/ground/shelf photos are no longer applied here:
            that code was removed for good on 13 Dec 2026. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "document.documentElement.classList.add('porch-booting');try{var pbt=localStorage.getItem('porch-colours-v2');if(pbt){var pbo=JSON.parse(pbt);for(var pbk in pbo)document.documentElement.style.setProperty(pbk,pbo[pbk]);}if(localStorage.getItem('porch-mode-v1')==='dark')document.documentElement.classList.add('pb-dark');document.documentElement.classList.add('pb-on')}catch(e){document.documentElement.classList.add('pb-on')}try{var b=localStorage.getItem('porch-bright');if(b==null||b===''){var legacy=localStorage.getItem('porch-feel');b=legacy==='lamp'?'8':legacy==='quiet'?'46':'100';}var n=parseInt(b,10);if(!(n>=0&&n<=100))n=100;var t=n/100;document.documentElement.style.setProperty('--porch-dim',((1-t)*0.4).toFixed(3));document.documentElement.style.setProperty('--porch-gain',(1+Math.pow(t,1.5)*1.05).toFixed(3));document.documentElement.style.setProperty('--porch-wash',(Math.pow(t,2.4)*0.48).toFixed(3));delete document.documentElement.dataset.feel;var fl=document.createElement('link');fl.rel='stylesheet';fl.href='https://fonts.googleapis.com/css2?family=Fredoka:wght@500&family=Source+Sans+3:ital,wght@0,400;0,600;0,700;1,400&display=swap';fl.media='print';fl.onload=function(){this.media='all'};document.head.appendChild(fl);0}catch(e){}",
          }}
        />
        <HeadContent />
      </head>
      <body>
        <AuthProvider>
          <PrayerBed />
          <Unveil />
          <Outlet />
        </AuthProvider>
        <Scripts />
      </body>
    </html>
  ),
});
