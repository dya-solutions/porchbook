# Porchbook online: the private test site

**Address:** https://porchbook.app (test data only while JT builds; no real members yet). www.porchbook.app sends people to porchbook.app.

## How it is set up

| Part | Where | Notes |
| --- | --- | --- |
| Code | A **private** GitHub repository called `porchbook` | Never make it public: it contains the `bibles-private` folder. |
| Website | A Vercel project called `porchbook`, in JT's Vercel account (team DYA) | It is separate from the Numbers Radio project. Its functions run in Frankfurt (fra1), next to the database. |
| Database | Neon (free), added from the Vercel project's **Storage** tab | Vercel fills in `DATABASE_URL` by itself. The app creates and updates its own tables when it starts. |
| Photos and files | Vercel Blob (free, **private** store `porchbook-files`, Frankfurt), added from the **Storage** tab | Vercel fills in `BLOB_STORE_ID` by itself. Since "Ready for real members", every new photo and upload goes here, not into the database. Files are private: the app hands each one only to people allowed to see it. |
| Emails | Brevo (free plan: 300 emails a day), sending from no-reply@porchbook.app as "Porchbook" | Online, codes are always really emailed. The "code on screen" test mode only works on JT's computer. |
| Address | porchbook.app and www.porchbook.app → Vercel | Two records in Cloudflare (where porchbook.app's DNS is managed), both set to **DNS only** (grey cloud): `CNAME @ → 3efd5aafdb7b1ce5.vercel-dns-017.com` (or Vercel's A records) and `CNAME www → 3efd5aafdb7b1ce5.vercel-dns-017.com`. On Vercel, www redirects (308) to porchbook.app. |
| Search engines | Told not to list the site | Controlled by the `PORCH_NOINDEX` and `VITE_PORCH_NOINDEX` settings. They stay `1` until JT says we're launching; then remove both and rebuild. |

## The settings (Vercel → the project → Settings → Environment Variables)

None of these are ever in the code or in git.

| Setting | What it is | Where the value comes from |
| --- | --- | --- |
| `DATABASE_URL` | The Neon database's address | Added automatically when Neon is connected |
| `BLOB_STORE_ID` | Which Blob store to use | Added automatically when Blob is connected. Vercel now connects Blob this way, without a separate key. |
| `BLOB_READ_WRITE_TOKEN` | The older way of connecting Blob | **Not needed.** Since "Ready for real members", the "previously" video also works with `BLOB_STORE_ID` (the phone gets a short-lived signed address and sends the video straight to the private store). |
| `BETTER_AUTH_SECRET` | Keeps sign-ins safe | A long random value, made on JT's computer in `ONLINE-SECRET.txt` (next to the code folder, never uploaded) |
| `BETTER_AUTH_URL` | The site's own address (sign-in only works there) | `https://porchbook.app` |
| `BREVO_API_KEY` | Lets the site send emails through Brevo | Brevo → your name (top right) → SMTP & API → API Keys → Generate a new API key |
| `BREVO_SENDER_EMAIL` | Who the emails come from | `no-reply@porchbook.app` |
| `BREVO_SENDER_NAME` | The sender's name | `Porchbook` |
| `PORCH_PLATFORM_OWNERS` | Who is the platform owner (approves new porches, edits the FAQ). **The only source** (16 Dec 2026): at every start the owners become exactly these emails (by sign-in email); anyone else is removed | JT's own email (more than one: separate them with commas) |
| `PORCH_NOINDEX` | Tells search engines not to list the site | `1` |
| `VITE_PORCH_NOINDEX` | The same, inside each page | `1` |

**Never set `PORCH_TEST_MODE` online.** (The site refuses it anyway.)

## Test data (while JT builds)

Two made-up churches, **Alpha Test Church (TEST)** and **Bravo Test Church (TEST)**, with made-up people, and one made-up ministry, **Alpha Worship Team (TEST)**, run by Ada (a member of Alpha). They're added by `scripts/online-test-data.mjs`.
- **Who's in them:**
  - **Alpha:** Pastor Alpha (admin), Ada and Ben (members), and Wanda and Walter (waiting to join).
  - **Bravo:** Pastor Bravo (admin), Cora (member), and Wesley (waiting to join).
- **Every test person's email ends in `@test.porchbook.app`.** That is a made-up address nobody can own, so no code is ever emailed to them.
- **Every test church and the test ministry** are listed in the table `porch_test_data`, and their names end in "(TEST)".
- **Rehearsed on 26 November** on a copy of JT's local database: add, show, the "count only" remove and the real remove all worked, and the made-up people could log in and saw the right things.
- It only runs once the online site is on the 26 November version (it checks, and says so if not).
- **Their passwords** are only in `TEST-ACCOUNT.md`, next to the code folder (never uploaded).

The script needs the address of the database **the live site uses** (its Production branch). It's kept in `NEON-URL.txt` next to the code folder, as one line `DATABASE_URL=postgresql://…`, and is never uploaded.
- **Where to copy it:** Vercel → Storage → porchbook → **Open in Neon**. In Neon, choose **Connect**, pick the branch the live site uses (the Production one, usually called `main` or `production`, not a preview or development branch, and not `before-m1-m2`), and copy the connection string.
- **The script checks first.** If the address belongs to another copy (one without the live site's newest tables), it says so and changes nothing. That happened on 26 November: the first address copied was an older development copy. Nothing was written to it.

- See what's there: `node --env-file=../NEON-URL.txt scripts/online-test-data.mjs show`
- Add the test churches: `node --env-file=../NEON-URL.txt scripts/online-test-data.mjs add ../TEST-ACCOUNT.md`

## Before inviting real members (checklist)

Do these in order. Tick each one off here when done.

1. [x] **Make a named backup** in Neon called `before-real-members` (made by JT on 9 Dec 2026) (see "Backups of the database" below). Do this first, before anything else on this list.
2. [ ] **Move older files to Blob:** sign in as the platform owner → the **Platform** tab in the bottom bar → **Photos and uploads** → press **Move … to Blob storage**. It moves a few at a time and keeps going until it says "Done". (Only the test data's files are there today.)
3. [ ] **Read the privacy page** (https://porchbook.app/privacy). Every yellow "[JT, please check: …]" mark is something to confirm. Tell Claude the answers; Claude updates the page and removes the marks.
4. [ ] **Check Brevo:** log in to Brevo, check the sender `no-reply@porchbook.app` is still verified, and send yourself a "Forgot password?" code on porchbook.app to see one arrive.
5. [x] **Remove the test data** (done 10 Dec 2026: 8 test accounts, 3 test porches and 68 other rows; no real people affected; test passwords section deleted from TEST-ACCOUNT.md) (the made-up churches and people), **only when real members are about to join**:
   - First count what would go (nothing is removed): `node --no-warnings --env-file=../NEON-URL.txt scripts/online-test-data.mjs remove`
   - Then really remove it: `node --no-warnings --env-file=../NEON-URL.txt scripts/online-test-data.mjs remove --yes`
   - **What goes:** every `@test.porchbook.app` account, both test churches, the test ministry, and everything posted in them.
   - **What stays:** real people who joined a test church to try it just leave it; their accounts stay.
   - Then delete the test passwords section from `TEST-ACCOUNT.md`.
6. [ ] **Let search engines in (only when you announce the launch):** remove `PORCH_NOINDEX` and `VITE_PORCH_NOINDEX` from Vercel's settings, then redeploy (Deployments → the newest → **Redeploy**).
7. [x] **Run the live lock check** (done 10 Dec 2026: OK. With the test churches gone it now asks as one real member of each church with members) (read-only, changes nothing): `node --no-warnings --env-file=../NEON-URL.txt scripts/online-lock-check.mjs`. It must end with "LIVE LOCK CHECK: OK". (Run it after removing the test data too; with no test churches left it can only check the set-up, not the forgetful queries.)
8. [x] **Check the platform owner setting** `PORCH_PLATFORM_OWNERS` holds only the emails that should approve porches. (Checked 10 Dec 2026: the only platform owner is visionbearer.dya@gmail.com, JT's account named "John Travis Ssali". JT decided to keep it that way.)
9. [ ] **Sign in once on your phone as yourself**, start your real church, and approve it, before inviting anyone. (10 Dec 2026: Manifest Al Zahya is approved and is the first real church. The old built-in Phaneroo porch (#1) was removed on 10 Dec 2026, after its 4 waiting people were emailed. Phaneroo Mbarara's leaders will start their own porch through Start a porch. Set-up steps for both: ../SETUP-GUIDE.md.)

## The platform owner's tools (since 10 Dec 2026)

The platform owner has a **Platform** tab in the bottom bar (only they see it). Its number badge shows porches waiting for approval. When someone starts a porch, the owner also gets a bell alert, a phone alert and a short email.

What's in Platform:
- **Waiting for approval:** Approve or Decline each porch right there.
- **All porches:** every porch, with its status and its Lead admin. Porches with no admin are shown in red.
- **Assign a Lead admin:** pick a porch, then type an email or username. It refuses, and says why, if the person has no account, hasn't confirmed their email, or is in another church.
- **Blocked attempts**, and **Photos and uploads.**

The old address /porches-waiting now opens Platform.

## How to update the site after a future stage

1. On JT's computer, Claude saves the stage (an undo point) as usual.
2. Claude sends it to GitHub: `git push`.
3. **Vercel sees the change and rebuilds the site by itself**, in about 2 to 4 minutes. You can watch it under the project's **Deployments** tab. The newest one shows **Ready** when it's live.
4. If something goes wrong, open **Deployments**, choose the previous one that worked, and press **Promote** (or **Instant Rollback**). The site goes back straight away.

The database keeps its data between updates. New tables and columns are added by the app itself when it starts.

## After every push (Claude does this each time)

Since 5 December 2026, after every push to GitHub, Claude runs one read-only check and tells JT if anything looks wrong:

`node --no-warnings --env-file=../NEON-URL.txt scripts/after-push-check.mjs`

It does three things and ends with **AFTER-PUSH CHECK: OK** (or says what's wrong):
1. **Waits for Vercel** to build exactly the version just pushed and show it **Ready** (up to 15 minutes). If the build fails, it stops there; the previous version stays live.
2. Opens a few pages of porchbook.app, then runs the **live lock check** (`scripts/online-lock-check.mjs`): the limited database account works, every private table is locked, and queries that "forget" the church check, asked as test people, return nothing from the other church. It only reads; nothing changes.
3. Reads the **new version's live logs** and lists any errors. (A Postgres "SSL modes" warning is harmless and ignored.)

If something is wrong and the site is broken: Vercel → Deployments → the previous version → **Promote** (or Instant Rollback) puts the old version back at once.

The two-church test also runs before every push. Its throwaway database now runs as an owner account shaped like Neon's (not all-powerful), and checks that this account may switch to the limited one. That check would have caught the 2 December outage.

## Backups of the database (Neon branches)

A Neon "branch" is a full, free copy of the database at one moment. It's how we make a named backup.

**How to make one** (about a minute):
1. Vercel → Storage → porchbook → **Open in Neon**.
2. In Neon, open **Branches** → **Create branch**.
3. **Parent branch:** the main one the live site uses (`main` or `production`). **Include:** "Current data" (the newest). **Name:** what it's before, for example `before-real-members`.
4. Press **Create**. Nothing on the live site changes. Add it to the table below.

**How to restore one** (going back to how things were when it was made):
1. **The code first:** Vercel → **Deployments** → choose the last deployment from before the backup → **Promote** (or **Instant Rollback**). This puts back the code that matches the data.
2. **The data:** Neon → **Branches** → choose the main branch → **Restore** → choose **From another branch** → pick the backup branch → Restore. Neon keeps the replaced data as a backup branch of its own, so this can be undone too.
3. Open https://porchbook.app and check it works.
- **Anything posted after the backup was made is lost** by step 2. With real members, tell them first, and only do it for a serious problem.
- Restoring only a few rows (not the whole database) is possible too: ask Claude, who can compare the backup branch with the live one.

| Branch | Made | Before |
| --- | --- | --- |
| `before-m1-m2` | 25 Nov 2026 | Many porches, steps M1 and M2 (Psalmist; the membership list `porch_members`) |
| `before-real-members` | 9 Dec 2026 | Inviting the first real members (step 1 of the checklist above) |

**How to go back to `before-m1-m2` if ever needed** (do both, in this order):
1. **The code:** in Vercel, open **Deployments**, choose the last deployment *before* "M1 + M2" (commit `4094673`, "Decisions 24-34…"), and press **Promote** (or **Instant Rollback**). The site goes back to the old code straight away.
2. **The data:** in Neon, open **Branches**, choose the main branch → **Restore** → restore from the branch `before-m1-m2`. Neon keeps the replaced data as a backup branch of its own, so this step can be undone too.
   - Anything posted or changed online after the backup was made is lost by this step. While only test data is online, that doesn't matter.
3. Open https://porchbook.app and check it works.

**Going back only the code (step 1)** is fine for a quick fix: the old code ignores the new membership list and puts back its own "one porch each" rules when it starts. The one thing that wouldn't work is starting a new "Gospel artist" porch, since the database now calls that type Psalmist. **To go back fully, do both steps.**

Delete old backup branches in Neon once a change has settled, as the free plan allows only a few branches.

## Good to know

- **The free limits:** Neon has 0.5 GB of database, Blob has 1 GB of files, and Brevo sends 300 emails a day. That's plenty for testing.
- **Photos and uploads** (post photos, profile pictures, office PDFs, Read shelf PDFs, event flyers, note pictures, the "previously" video) go to Blob online. On JT's computer they stay in the local database, as before.
- **Still in the database:** the porch decorations and sounds an admin chooses (porch photo, ground, carpet, ceiling, button and message sounds, covers) and the radio's files. They're small and few; moving them can come later.
- **The database lock:** the app asks the database as the signed-in person (the role `porch_app`), and Postgres row-level security hands back only that person's church's private rows. Set-up work and the few deliberate cross-church jobs (the platform owner's tools, deleting an account) run as the database owner.
- **Limits on emails:** at most 4 email codes an hour to one email address, 10 an hour from one device, and 5 new accounts an hour from one device. Together with Brevo's 300 a day, nobody can use them all up from one phone.
- **Not online yet:** calls between phones (Stage 8 sets up a free way). The test site can show the calls screen, but calls may not connect.
- **The local copy** on JT's computer keeps working exactly as before. It does not use the online database.
