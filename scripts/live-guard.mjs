// 16 Dec 2026 (JT: "make sure no script or test can ever write to the LIVE database except the read-only
// checks and the scripts I explicitly approve (count first, then confirm)").
//
// Every script that may reach the live database imports this FIRST:   import "./live-guard.mjs";
// Against any database that isn't on this computer, it refuses every statement that could change
// something, unless the script was started with --yes (which JT gives only after seeing the count).
// So by default every such script is read-only: it can count, look and check, nothing else.
import { createRequire } from "node:module";

// The app's own copy of pg (porchbook/node_modules), which every script here loads.
const pg = createRequire(import.meta.url)("pg");

export const writesApproved = process.argv.includes("--yes");

/** Statements that only read (or manage a read-only transaction). Anything else is a change. */
const READ_START = /^(select|with|show|explain|values|table|begin\s+read\s+only|start\s+transaction\s+read\s+only|rollback|savepoint|release|set\s+local|set\s+role|reset|end)\b/i;
const CHANGES = /\b(insert|update|delete|merge|create|alter|drop|truncate|grant|revoke|copy|vacuum|reindex|cluster|refresh|import)\b/i;

/** True when the statement could change the database. */
export function changes(sql) {
  const text = String(sql ?? "")
    .replace(/--[^\n]*/g, " ")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/'(?:[^']|'')*'/g, "''")
    .trim();
  if (!READ_START.test(text)) return true;
  if (/^with\b/i.test(text) && CHANGES.test(text)) return true;
  if (/^select\b/i.test(text) && /\b(nextval|setval|set_config\s*\(\s*'(?!app\.)|pg_terminate_backend|lo_unlink)\b/i.test(text)) return true;
  return false;
}

const onThisComputer = (host) => !host || /^(localhost|127\.0\.0\.1|::1|\/)/.test(String(host));

if (pg?.Client && !pg.Client.prototype.__liveGuard) {
  const query = pg.Client.prototype.query;
  pg.Client.prototype.query = function guarded(config, ...rest) {
    const text = typeof config === "string" ? config : config?.text;
    if (!writesApproved && !onThisComputer(this.connectionParameters?.host) && changes(text)) {
      const error = new Error(
        "LIVE GUARD: refused. This script may only READ the live database. To change it, first run it without --yes to see the count, get JT's OK, then run it with --yes.",
      );
      const callback = rest.find((arg) => typeof arg === "function");
      if (callback) return void process.nextTick(() => callback(error));
      return Promise.reject(error);
    }
    return query.call(this, config, ...rest);
  };
  pg.Client.prototype.__liveGuard = true;
}
