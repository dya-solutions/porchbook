# Moving Porchbook to Railway: a plan only (22 Dec 2026)

Nothing here has been done. Nothing has been changed on Railway, Vercel or Neon. This plan is for JT to read and decide.

## 1. Where things stand after the wake-up fix (CHANGES.md #61)

These are real measurements of porchbook.app after 13 or more quiet minutes. They were taken from this computer as a signed-out visitor; requests go through Vercel's Mumbai doorway to the server in Frankfurt.

| Step after a quiet spell | Before the fix | After the fix |
|---|---|---|
| The server starts (Vercel) | 1.9 s | 1.0 s (the same work; it varies from 1 to 2 s) |
| The database wakes, plus the start-up set-up | 3.1 s | 1.1 s |
| ... of which set-up statements sent at wake | 515 (about 1.5 to 2 s) | 1 (5 ms) |
| ... of which the database waking (Neon free) | about 1.2 s | 1 to 2.5 s (unchanged; it varies) |
| Each screen's own set-up the first time it opens | 2 to 30+ statements per screen; Groups, Offices and "Who's on the porch" sent them on every visit | none |
| The same steps when warm | 0.3 to 0.4 s | 0.3 s |
| Signed-out first screen in a real browser (one try each) | 2.3 s | 4.5 s (this time the database took 2.5 s to wake; the stamp check took 28 ms) |

Members can't be measured directly. A member's first screen after a quiet spell was roughly: server start (1 to 2 s), database wake (1.2 s), start-up set-up (1.5 to 2 s), then each screen's own set-up, then the screen. That is about 6 to 10 seconds, which matches what JT saw. Now it is roughly server start plus database wake, about **2.5 to 4 s**. During that time a calm "Waking up…" note shows, and nothing says "couldn't load".

## 2. What would still be slow on Vercel + Neon free

- **The server's cold start, about 1 to 2 s.** Vercel stops the server when nobody uses it. The next visitor waits while a new one starts and loads all of Porchbook's server code. This happens after roughly 10 to 15 quiet minutes, and also right after each update.
- **The database waking, about 1 to 2.5 s.** Neon's free plan always goes to sleep after 5 quiet minutes, and this can't be switched off on the free plan.
- Together, the first person after a quiet spell (often the first person each morning, or in a quiet church) waits about 2.5 to 4 s. Everyone after them in the next few minutes gets the warm speed.

## 3. What moving to Railway would fix

Railway runs Porchbook as a server that **stays awake**, with its own Postgres database that also **stays awake**, both in the same data centre.

- No server cold start: 1 to 2 s saved.
- No database wake: 1 to 2.5 s saved.
- Each database question takes about 1 ms on Railway's private network, against a few ms from Vercel to Neon. This matters little now that set-up no longer runs on every wake.
- **Result:** the first visitor after a quiet spell gets about the same speed as everyone else, around 0.3 to 0.6 s plus their own connection.

It would not fix:
- slow mobile data in Uganda;
- the first download of the app on a new phone;
- the calls relay, which stays on Cloudflare as today.

## 4. Estimated monthly cost

These are Railway's published rates (December 2026): memory $10 per GB per month, processor $20 per vCPU per month, disk $0.15 per GB per month, and data out $0.05 per GB.

| Part | Likely size | Per month |
|---|---|---|
| Porchbook server (always on) | about 0.4 GB memory, small CPU | about $5 to 6 |
| Postgres (always on) | about 0.3 GB memory, 1 GB disk (the database is 18.5 MB today) | about $4 |
| Data out to phones | 10 to 30 GB | about $0.50 to $1.50 |
| **Total use** | | **about $10 to 12** |

- **On the Pro plan ($20 a month, with $20 of use included):** this fits inside the $20, so about $20 a month in total.
- **On the Hobby plan ($5 a month, with $5 of use included):** about $10 to 12 a month in total.
- **Growth:** more churches and more users raise the server's memory and the data out. At 10 times today's use, expect about $25 to 40 a month.

The Cloudflare calls relay (with its 800 GB stop) and Brevo email are separate and stay free as today. Files: see 5a (Cloudflare R2, free up to 10 GB stored, with no charge for downloads).

## 5. Where things would live

- **Server:** Railway, region **EU West (Amsterdam)**, the closest Railway region to Uganda and to today's Frankfurt.
- **Database:** Railway Postgres, same region, on its private network. Railway's own volume backups would be switched on (check which plan includes them when doing it). A weekly copy would also be kept off Railway.
- **Photos, PDFs and uploads:** see section 5a. As Porchbook is connected today, Railway **cannot** reach the Blob store, so this has to be settled before the switch.
- **porchbook.app:** the web address would point to Railway instead of Vercel.
- **Optional, and free:** Cloudflare in front, to serve the app's files from a doorway near Uganda, as Vercel's network does today.

## 5a. Can Railway use our Vercel Blob storage? (checked 22 Dec 2026)

**Not as it is connected today.** Porchbook reaches its private Blob store ("porchbook-files", Frankfurt) with `BLOB_STORE_ID` and **Vercel's own sign-in token (OIDC)**. It has no Blob key.

- Vercel creates that sign-in token only inside its own servers, for each update. Outside Vercel it doesn't exist. (On a developer's computer, `vercel env pull` gives a copy that lasts 12 hours.)
- Vercel's docs say code that runs "on another host" needs a **read-write token** (`BLOB_READ_WRITE_TOKEN`), a long-lived key for the store. This works for private stores too.
  - Sources: [vercel.com/docs/vercel-blob](https://vercel.com/docs/vercel-blob) and [private storage](https://vercel.com/docs/vercel-blob/private-storage).
- A store connected the newer way only gets that key if the box "Add a read-write token env var to this connection" was ticked, and ours wasn't. Vercel shows the box when connecting a store to a project, or under **Update Project Connection**. The docs don't say clearly whether an existing connection can get it.
- **Cost if we stayed on Blob from Railway:** every photo or PDF Porchbook fetches from Blob counts as Blob data transfer, and we use Vercel's free plan (1 GB stored, 10 GB transfer a month). On the free plan, going over the limit doesn't cost money: Blob is **switched off for 30 days**. That is a real risk for a growing app. Source: [Blob usage and pricing](https://vercel.com/docs/vercel-blob/usage-and-pricing).

So there are two ways:

1. **Quick (a few minutes, JT in the Vercel dashboard):** Storage → porchbook-files → Projects → Update Project Connection, then tick "Add a read-write token env var". If Vercel offers it, copy `BLOB_READ_WRITE_TOKEN` into Railway's settings. Porchbook already uses that key when it's there (`stored-file.server.ts`), so no code changes. It keeps the 10 GB a month limit, and the store stays tied to a Vercel account we'd otherwise stop using. **Fine for the trial week, not long term.**
2. **Recommended: move the files to Cloudflare R2** (Porchbook already uses a Cloudflare account for the calls relay).
   - **Free plan:** 10 GB stored, 1 million writes and 10 million reads a month. Downloads (egress) are **free**, so there is no transfer limit to hit. After the free amount it's about $0.015 per GB a month. Source: [developers.cloudflare.com/r2/pricing](https://developers.cloudflare.com/r2/pricing/).
   - **Private:** the bucket stays private. Porchbook keeps serving every file through its own address, with the same checks (who may see it, signed links that expire). R2 can make the same short-lived signed links.
   - **Code (one small stage, about half a day):** `stored-file.server.ts` gets an "r2" mode beside "blob". It stores, reads, deletes and signs links with R2's standard (S3-style) interface. The database keeps `blob:<path>` references, and the path stays the same, so no database rows change. The two-church test's pretend storage covers it, as it covers Blob today.
   - **Moving the files:** a one-off script copies every file from Blob to R2, keeping each path. It counts them on both sides and opens a sample. Today that's a few MB, so it takes seconds; it reads from Blob once, inside Vercel's free transfer.
   - **Order:**
     1. Add the R2 mode and test it (two-church test).
     2. Copy the files while Porchbook still runs on Vercel.
     3. Switch Vercel itself to R2 for a day or two (a setting), so we know R2 works before Railway is involved.
     4. Then move to Railway, which uses the same R2 settings.
     5. Blob stays untouched for the two weeks as the way back.
   - **New settings:** `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`. Like the other keys, they are kept in a file that never goes to GitHub, and never shown on screen.

**24 Dec 2026: step 1 is built** (CHANGES.md #65, R2-SETUP.md). The R2 code and the copy tool are live; R2 is used once JT adds the settings, copies the files and sets `PORCH_FILES=r2`.

**Plan with JT's timing (Railway after R9, before the trial week):**
1. Do the R2 move as its own small stage right after R9, while still on Vercel.
2. Then do the Railway move.

That way each step can be undone on its own, and the trial week starts on storage that has no monthly transfer limit.

## 6. What would change in the code (one stage, about a day)

- Build Porchbook as an ordinary Node server instead of for Vercel. This is the "nitro" setting in vite.config.ts.
- **The LIVE GUARD:** today it allows the live database only when `VERCEL` is set. It would get its own switch (for example `PORCH_HOSTED=1`), set only on Railway, so this computer still can never touch live data.
- **Build steps:** migrations and `setup-on-update.mjs` would run as Railway's "pre-deploy" step, so each update sets the database up once before it goes live, as Vercel's build does now.
- **Checks:** the after-push check reads Vercel's logs today and would read Railway's instead.
- **Settings:** the same names (VAPID keys for alerts, Cloudflare, Brevo, the Blob key, PORCH_NOINDEX=1 and the rest), copied into Railway by JT.

## 7. How to switch safely, and back

1. **Rehearsal, with no live data:** deploy to a Railway address (for example porchbook-production.up.railway.app) with an empty database and the test accounts only. Run the two-church test against it and take the phone checks.
2. **Copy the data (needs JT's yes):** take a copy of the live Neon database and load it into Railway Postgres. At 18.5 MB this takes seconds. Compare row counts table by table, and run the lock check (every church table locked).
3. **The switch, at a quiet hour:**
   - Put up a 5-minute "Porchbook is updating" note.
   - Take a final copy from Neon to Railway.
   - Point porchbook.app at Railway.
   - Run the after-push check. Make a test call and sign in on a real phone.
4. **Keep Vercel and Neon as they are for 2 weeks.** Nothing is deleted.
5. **Going back:** point porchbook.app back at Vercel (minutes). Anything members wrote on Railway in the meantime would be copied back to Neon with the same copy step in reverse. This needs JT's yes, because it writes to the live database.

## 8. Honest recommendation

- **First, use the fix for a few days.** The biggest delay, the 515 set-up statements at every wake plus each screen's own set-up, is gone. A quiet spell should now cost about 2.5 to 4 s instead of about 10, with a calm note instead of an error. If members find that acceptable, staying on Vercel + Neon free costs nothing.
- **If the remaining 2.5 to 4 s still bothers members, move to Railway, app and database together.** This is the only change that removes both sleeps. It costs about $10 to 20 a month on the plan you already pay for. It is a well-understood move, and it can be undone for two weeks.
- **I don't recommend half-steps.** Moving only the server keeps Neon's sleep. Keeping Neon awake from an always-on server would use up the free plan's monthly hours. Paying Neon to stay awake costs about as much as Railway, but it still leaves Vercel's cold start.
