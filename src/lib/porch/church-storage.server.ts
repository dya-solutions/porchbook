// 12 Dec 2026 (JT): each church has a storage allowance for its uploaded files: books, prayer music,
// photos and flyers. 150 MB unless the platform owner raises it (Platform → Storage). An upload that
// would go over it is refused with a clear message; admins see what's used, and the biggest files
// with a delete button each, in Manage → Settings → Storage.
//
// How big each file is: a file in Blob is asked about once and the answer is kept next to it (in a
// "<column>_size" column holding "<bytes> <reference>", so a replaced file is measured again). A file
// still in the database is measured from its own length. Personal files (profile pictures, chat
// photos, note pictures) aren't counted: they aren't the church's uploads. Office PDFs count too (JT,
// 12 Dec 2026): an office book page's PDF, and its saved head-of-office copy when that is a different file.
import type { Sql } from "@/lib/db";
import { isStoredInBlob, storedSize } from "@/lib/porch/stored-file.server";
import { setupDone } from "@/lib/setup-state";

export const MB = 1024 * 1024;
export const DEFAULT_ALLOWANCE_MB = 150;
/** Vercel Blob's free plan. */
export const FREE_PLAN_BYTES = 1024 * MB;
/** 24 Dec 2026: Cloudflare R2's free plan (10 GB stored; downloads are free). */
export const R2_FREE_BYTES = 10 * 1024 * MB;

export type FileKind = "book" | "cover" | "prayer" | "photo" | "flyer" | "church" | "office" | "office-copy" | "market";

type Place = {
  kind: FileKind;
  table: string;
  /** The row's key (as text). */
  key: string;
  column: string;
  /** What the admin sees for the file. */
  label: string;
  /** Takes the file off its row ($1 = church, $2 = key). */
  clear: string;
  /** Only rows where this holds (e.g. a copy that isn't the same file as the original). */
  where?: string;
};

const PLACES: Place[] = [
  { kind: "book", table: "read_docs", key: "key", column: "pdf", label: "'Book file: ' || title", clear: "update read_docs set pdf = '' where porch_id = $1 and key = $2" },
  { kind: "cover", table: "read_docs", key: "key", column: "cover", label: "'Book cover: ' || title", clear: "update read_docs set cover = '', cover_at = now() where porch_id = $1 and key = $2" },
  { kind: "prayer", table: "prayer_track", key: "id", column: "audio_file", label: "'Prayer music: ' || coalesce(nullif(audio_name, ''), 'uploaded song')", clear: "update prayer_track set audio_file = null, audio_name = null where porch_id = $1 and id::text = $2" },
  { kind: "photo", table: "posts", key: "id", column: "photo", label: "'Post photo: ' || coalesce(nullif(left(regexp_replace(body, '\\s+', ' ', 'g'), 40), ''), 'a post')", clear: "update posts set photo = '', photo_mime = '' where porch_id = $1 and id::text = $2" },
  { kind: "flyer", table: "pb_events", key: "id", column: "flyer", label: "'Event flyer: ' || coalesce(nullif(title, ''), 'an event')", clear: "update pb_events set flyer = '' where porch_id = $1 and id::text = $2" },
  // An office book page's PDF ("Office PDF: <office> · <page>"). Deleting it takes the PDF off the
  // page; the saved copy goes too when it is the very same file.
  { kind: "office", table: "office_pdfs", key: "office_key || '/' || part", column: "pdf", label: "'Office document (private to the team of ' || coalesce((select o.name from offices o where o.key = office_pdfs.office_key and o.porch_id = office_pdfs.porch_id), office_key) || ')'", clear: "update office_pdfs set hoo_pdf = case when hoo_pdf = pdf then null else hoo_pdf end, pdf = '', book = '' where porch_id = $1 and office_key || '/' || part = $2" },
  { kind: "office-copy", table: "office_pdfs", key: "office_key || '/' || part", column: "hoo_pdf", label: "'Office PDF (saved copy): ' || coalesce((select o.name from offices o where o.key = office_pdfs.office_key and o.porch_id = office_pdfs.porch_id), office_key) || ' · ' || part", where: "hoo_pdf is distinct from pdf", clear: "update office_pdfs set hoo_pdf = null where porch_id = $1 and office_key || '/' || part = $2 and hoo_pdf is distinct from pdf" },
  // 24 Dec 2026: Porch Market photos (market.ts). Deleting one takes it off its post.
  { kind: "market", table: "market_photos", key: "id", column: "data", label: "'Market photo: ' || coalesce((select p.title from market_posts p where p.id = market_photos.post_id), 'a post')", clear: "delete from market_photos where porch_id = $1 and id::text = $2" },
  { kind: "church", table: "porch_photos", key: "porch_id", column: "data", label: "'Church photo'", clear: "delete from porch_photos where porch_id = $1 and porch_id::text = $2" },
];

export type ChurchFile = { kind: FileKind; key: string; label: string; bytes: number };

const ready = new Set<string>();
async function placeReady(sql: Sql, place: Place): Promise<boolean> {
  const id = `${place.table}.${place.column}`;
  if (ready.has(id)) return true;
  const there = await sql.query("select 1 from information_schema.columns where table_schema = 'public' and table_name = $1 and column_name = $2", [place.table, place.column]);
  if (!there.length) return false;
  const porch = await sql.query("select 1 from information_schema.columns where table_schema = 'public' and table_name = $1 and column_name = 'porch_id'", [place.table]);
  if (!porch.length) return false;
  await sql.query(`alter table ${place.table} add column if not exists ${place.column}_size text`);
  ready.add(id);
  return true;
}

export async function ensureAllowance(sql: Sql) {
  if (setupDone()) return; // 22 Dec 2026: already done at this update (setup-all.server.ts)
  if (ready.has("porches.storage_mb")) return;
  await sql.query("alter table porches add column if not exists storage_mb integer");
  ready.add("porches.storage_mb");
}

/**
 * Every counted file of one church, biggest first. Must run as the database owner (the caller has
 * already checked who is asking): a post photo in a room the admin isn't in still counts.
 */
export async function churchFiles(sql: Sql, porchId: number): Promise<ChurchFile[]> {
  const out: ChurchFile[] = [];
  for (const place of PLACES) {
    if (!(await placeReady(sql, place))) continue;
    const rows = await sql.query<{ k: string; label: string; ref: string | null; dbbytes: string | null; size: string | null }>(
      `select ${place.key}::text as k, ${place.label} as label,
              case when ${place.column} like 'blob:%' then ${place.column} end as ref,
              case when ${place.column} like 'blob:%' then null
                   else (octet_length(regexp_replace(${place.column}, '^data:[^,]*,', '')) * 3 / 4)::bigint end as dbbytes,
              ${place.column}_size as size
         from ${place.table} where porch_id = $1 and coalesce(${place.column}, '') <> ''${place.where ? ` and ${place.where}` : ""}`,
      [porchId],
    );
    for (const row of rows) {
      let bytes = row.dbbytes == null ? NaN : Number(row.dbbytes);
      if (row.ref) {
        const kept = /^(\d+) (.*)$/s.exec(row.size ?? "");
        if (kept && kept[2] === row.ref) bytes = Number(kept[1]);
        else {
          const measured = await storedSize(row.ref).catch(() => null);
          if (measured == null) continue; // the file is gone from storage: nothing to count
          bytes = measured;
          await sql.query(`update ${place.table} set ${place.column}_size = $1 where porch_id = $2 and ${place.key}::text = $3`, [`${measured} ${row.ref}`, porchId, row.k]);
        }
      }
      if (Number.isFinite(bytes)) out.push({ kind: place.kind, key: row.k, label: row.label, bytes });
    }
  }
  return out.sort((a, b) => b.bytes - a.bytes);
}

/** A church's allowance in MB (150 unless the platform owner raised it). */
export async function allowanceMb(sql: Sql, porchId: number): Promise<number> {
  await ensureAllowance(sql);
  const rows = await sql.query<{ mb: number | null }>("select storage_mb as mb from porches where id = $1", [porchId]);
  const mb = Number(rows[0]?.mb ?? 0);
  return mb > 0 ? mb : DEFAULT_ALLOWANCE_MB;
}

export async function setAllowanceMb(sql: Sql, porchId: number, mb: number) {
  await ensureAllowance(sql);
  await sql.query("update porches set storage_mb = $1 where id = $2", [mb === DEFAULT_ALLOWANCE_MB ? null : mb, porchId]);
}

export async function churchUsage(sql: Sql, porchId: number) {
  const files = await churchFiles(sql, porchId);
  const used = files.reduce((sum, file) => sum + file.bytes, 0);
  return { files, used, allowance: (await allowanceMb(sql, porchId)) * MB };
}

/** "12.3": megabytes for people, one decimal under 100. */
export function mbText(bytes: number) {
  const mb = bytes / MB;
  if (mb >= 100) return String(Math.round(mb));
  return (Math.ceil(mb * 10) / 10).toFixed(1).replace(/\.0$/, "");
}

/**
 * Null when a new file of `incoming` bytes fits in the church's allowance, else the message to show.
 * `replacing` is the file it takes the place of (it stops counting). Runs as the database owner.
 */
export async function roomFor(sql: Sql, porchId: number, incoming: number, replacing?: string | null): Promise<string | null> {
  const { asOwner } = await import("@/lib/db");
  const { used, allowance } = await asOwner(() => churchUsage(sql, porchId));
  let freed = 0;
  if (replacing) {
    if (isStoredInBlob(replacing)) {
      const kept = await storedSize(replacing).catch(() => null);
      freed = kept ?? 0;
    } else freed = Math.floor((replacing.replace(/^data:[^,]*,/, "").length * 3) / 4);
    freed = Math.min(freed, used);
  }
  if (used - freed + incoming <= allowance) return null;
  return `Your church's storage is full: ${mbText(used)} MB of ${mbText(allowance)} MB is used, and this file needs ${mbText(incoming)} MB. An admin can delete big files in Manage → Settings → Storage.`;
}

/** Take one counted file away (its row stays: the book, post or event is kept, without the file). */
export async function clearChurchFile(sql: Sql, porchId: number, kind: FileKind, key: string): Promise<string | null> {
  const place = PLACES.find((p) => p.kind === kind);
  if (!place || !(await placeReady(sql, place))) return null;
  const rows = await sql.query<{ value: string | null }>(`select ${place.column} as value from ${place.table} where porch_id = $1 and ${place.key}::text = $2${place.where ? ` and ${place.where}` : ""}`, [porchId, key]);
  const value = rows[0]?.value;
  if (!value) return null;
  await sql.query(place.clear, [porchId, key]);
  return value;
}
