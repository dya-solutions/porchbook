// 16 Dec 2026: the live guard refuses changes to a remote database without --yes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { changes } from "./live-guard.mjs";

test("reads are allowed", () => {
  for (const sql of ["select 1", "  SELECT count(*) from posts", "with x as (select 1) select * from x", "begin read only", "rollback", "savepoint s", "set local role porch_app", "select set_config('app.user_id', $1, true)", "show search_path", "select \"updatedAt\" from \"user\""]) assert.equal(changes(sql), false, sql);
});

test("changes are refused", () => {
  for (const sql of ["insert into platform_owners values ('x')", "delete from platform_owners", "update profiles set email = 'x'", "begin", "commit", "create table t (x int)", "drop table t", "with gone as (delete from posts returning id) select count(*) from gone", "grant porch_app to me", "do $$ begin end $$", "select nextval('s')", "truncate posts"]) assert.equal(changes(sql), true, sql);
});
