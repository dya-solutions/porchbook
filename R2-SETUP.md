# Moving Porchbook's files to Cloudflare R2 (24 Dec 2026)

Porchbook stays on Vercel. Only where photos, PDFs, covers, prayer music, office documents, voice
notes and chat photos are kept changes: from Vercel Blob (1 GB free, and switched off for 30 days if
a month's 10 GB of downloads is used up) to Cloudflare R2 (10 GB free, downloads always free).

You do the clicking and type the keys yourself. The keys go only into Vercel's settings: never into
a chat, a file in the project, or GitHub.

## Part 1: Cloudflare (about 10 minutes)

Use the same Cloudflare account as the calls relay.

1. **Turn on R2.** In the Cloudflare dashboard, open **R2 Object Storage** in the left menu.
   - The first time, Cloudflare asks you to turn R2 on.
   - It may ask for a payment card even for the free plan. Nothing is charged while Porchbook stays
     under 10 GB stored, 1 million uploads and 10 million reads a month.
2. **Make the bucket.** Click **Create bucket**:
   - Name: `porchbook-files`
   - Location: **Automatic**, with the location hint **Western Europe (WEUR)**, closest to the
     database in Frankfurt.
   - Default storage class: **Standard**
   - Click **Create bucket**.
   - **Leave it private.** Don't turn on "Public access", the r2.dev address or a custom domain.
     Porchbook serves every file itself, after checking who may see it.
3. **Make the access key.** Go back to **R2 Object Storage**, then **Manage API tokens** (also
   called "API Tokens", on the right of the R2 page). Click **Create API token** (an *Account* token):
   - Token name: `porchbook-app`
   - Permissions: **Object Read & Write**
   - Specify bucket(s): **Apply to specific buckets only** → `porchbook-files`
   - TTL: **Forever**
   - Click **Create API Token**.

   The next page shows two keys **once only**: the **Access Key ID** and the **Secret Access Key**.
   Keep this page open for Part 2.
4. **Let phones upload straight to the bucket (CORS).** Open the bucket `porchbook-files`, then
   **Settings**, then **CORS policy**, and click **Add CORS policy** (or **Edit**). Replace what's
   there with this and click **Save**:

   ```json
   [
     {
       "AllowedOrigins": ["https://porchbook.app", "https://www.porchbook.app"],
       "AllowedMethods": ["PUT", "GET"],
       "AllowedHeaders": ["content-type"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```
5. **Your Account ID.** On the R2 page, the right-hand side shows **Account ID** (32 letters and
   numbers). You'll paste it in Part 2.

## Part 2: Vercel (about 5 minutes)

Open the Porchbook project, then **Settings**, then **Environment Variables**. Add these four, each for
**Production** only. Tick **Sensitive** for the secret key.

| Name | Value |
|---|---|
| `R2_ACCOUNT_ID` | the Account ID from step 5 |
| `R2_ACCESS_KEY_ID` | the Access Key ID from step 3 |
| `R2_SECRET_ACCESS_KEY` | the Secret Access Key from step 3 (tick Sensitive) |
| `R2_BUCKET` | `porchbook-files` |

**Don't add `PORCH_FILES` yet.** With only these four, Porchbook still uses Blob, but it can now
see R2 so the files can be copied.

Then update the live site so it picks the settings up: **Deployments**, then the newest one's **⋯**,
then **Redeploy**.

## Part 3: Copy the files (in Porchbook, as the platform owner)

Open **Platform**. The **Cloudflare R2** card (under "Photos and uploads") shows Blob and R2 side by
side: how many files and how many MB are in each, and how many are still to copy.

1. **Test an upload.** This sends a tiny test file from your browser straight to R2, checks it
   arrived and removes it.
   - It should say "Upload test passed".
   - If it mentions CORS, check Part 1 step 4.
2. **Copy.** Press **Copy N files to R2**. It shows the count and size first. Press **Yes, copy**
   only if the numbers look right (that is your yes). Each file keeps its place, so nothing in the
   database changes. **Nothing is deleted from Blob.**
3. **Count again.** The card should say "Every Blob file is in R2", with the same number of files on
   both sides.
4. **Check 5 files.** This opens 5 files at random in both stores and compares them byte for byte.

## Part 4: Switch to R2 (one setting)

In Vercel's Environment Variables, add `PORCH_FILES` with the value `r2` (Production), then
**Redeploy**. Platform's card then says "Files are kept in Cloudflare R2 now", and Storage shows
"of 10 GB (Cloudflare R2 free plan)".

- While both are connected, a file that isn't in R2 is still read from Blob, so nothing goes missing.
- New uploads go to R2.

## Going back to Blob (one setting)

Change `PORCH_FILES` to `blob` (or delete it), then **Redeploy**.

- Porchbook uses Blob again.
- Anything uploaded while on R2 is still read from R2, as long as the four R2 settings stay.

## After a week on R2

**Nothing is deleted from Blob until R2 has worked for a week and you say so.** Then we plan
removing the Blob store, as its own step with a count first.
