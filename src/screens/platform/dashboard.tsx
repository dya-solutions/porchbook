// 31 Dec 2026 (JT): the platform dashboard, inside Platform (owners only). Growth, activity, the
// sign-up funnel, every porch, what gets used, and the free limits (warning at 80%). Numbers only:
// never anyone's messages or private content. The numbers: src/lib/porch/activity.ts.
import { useState } from "react";
import { refreshData } from "@/lib/data/store";
import { useData } from "@/lib/data/use-data";
import {
  platformDashboard,
  type Funnel,
  type Limit,
  type PorchNumbers,
  type UseTotals,
} from "@/lib/porch/activity";
import { USE_NAMES, type UseKey } from "@/lib/porch/activity-keys";
import { kindName } from "@/lib/porch/porch-kinds";
import { BarChart, BarList, Meter, dayName, whole } from "@/ui/chart";
import { CardShapes, Chip, EmptyNote, Loaded } from "@/ui/parts";
import { useMe } from "@/screens/porch/porch-data";

const share = (part: number, of: number) => (of > 0 ? `${Math.round((part / of) * 100)}%` : "–");

export function PlatformDashboard() {
  const me = useMe();
  const state = useData(me.id ? `platform:dashboard:${me.id}` : null, () => platformDashboard(), {
    live: 300_000,
    liveHidden: 0,
    what: "the dashboard",
  });
  const [per, setPer] = useState<"day" | "week">("day");
  const [funnel, setFunnel] = useState<"all" | "recent">("all");
  return (
    <Loaded state={state} shapes={<CardShapes count={4} label="Counting the numbers" />}>
      {(data) => {
        if (!data.ok)
          return (
            <EmptyNote title="The dashboard is for Porchbook's owners">{data.error}</EmptyNote>
          );
        const newThisWeek = data.signups.days.slice(-7).reduce((sum, p) => sum + p.n, 0);
        const warnings = data.limits.filter((l) => l.known && l.used / l.of >= 0.8);
        return (
          <div className="pd-board">
            <div className="pd-head">
              <p className="pp-hint">
                Numbers only, counted on Porchbook itself (no outside analytics). Days are UTC days;
                today is {dayName(data.today)}.
              </p>
              <button
                type="button"
                className="ui-btn is-quiet"
                onClick={() => void refreshData("platform:dashboard")}
              >
                Refresh
              </button>
            </div>
            {warnings.length ? (
              <p className="ui-said is-bad" role="alert">
                Close to a free limit:{" "}
                {warnings.map((l) => `${l.name} (${share(l.used, l.of)})`).join(", ")}.
              </p>
            ) : null}

            <h2 className="pp-h2">Growth</h2>
            <div className="mg-stats">
              <Stat n={data.totals.accounts} label="Accounts" />
              <Stat n={data.totals.churches} label="Churches" />
              <Stat n={data.totals.ministries} label="Ministries" />
              <Stat n={newThisWeek} label="New this week" hint="Accounts made in the last 7 days" />
            </div>
            <div className="ui-card pp-card">
              <span className="pd-head">
                <span className="pp-row-name">New sign-ups</span>
                <span className="ui-chips pd-chips" role="group" aria-label="Per day or per week">
                  <Chip on={per === "day"} onClick={() => setPer("day")}>
                    Per day
                  </Chip>
                  <Chip on={per === "week"} onClick={() => setPer("week")}>
                    Per week
                  </Chip>
                </span>
              </span>
              {per === "day" ? (
                <BarChart points={data.signups.days} label="New sign-ups per day, last 30 days" />
              ) : (
                <BarChart
                  points={data.signups.weeks}
                  per="week"
                  label="New sign-ups per week, last 12 weeks"
                />
              )}
            </div>

            <h2 className="pp-h2">Activity</h2>
            <ActiveNumbers active={data.active} who="people" />

            <h2 className="pp-h2">Sign-up funnel</h2>
            <div className="ui-card pp-card">
              <span className="pd-head">
                <span className="pp-row-sub">From making an account to a first post.</span>
                <span className="ui-chips pd-chips" role="group" aria-label="Which accounts">
                  <Chip on={funnel === "all"} onClick={() => setFunnel("all")}>
                    All time
                  </Chip>
                  <Chip on={funnel === "recent"} onClick={() => setFunnel("recent")}>
                    Last 30 days
                  </Chip>
                </span>
              </span>
              <FunnelBars funnel={funnel === "all" ? data.funnel.all : data.funnel.recent} />
            </div>

            <h2 className="pp-h2">Every porch ({data.porches.length})</h2>
            <PorchTable porches={data.porches} />

            <h2 className="pp-h2">What gets used</h2>
            <UsedList use={data.use} />

            <h2 className="pp-h2">Free limits</h2>
            <div className="ui-card pp-card">
              <ul className="pd-limits">
                {data.limits.map((limit) => (
                  <LimitRow key={limit.key} limit={limit} />
                ))}
              </ul>
            </div>
          </div>
        );
      }}
    </Loaded>
  );
}

function Stat({ n, label, hint }: { n: number; label: string; hint?: string }) {
  return (
    <div className="ui-card mg-stat">
      <span className="mg-num">{whole(n)}</span>
      <span className="pp-row-name">{label}</span>
      {hint ? <span className="pp-row-sub">{hint}</span> : null}
    </div>
  );
}

/** Active today / this week / this month, how many come back, and active people per day. */
export function ActiveNumbers({
  active,
  who,
}: {
  active: {
    today: number;
    week: number;
    month: number;
    cameBack: number;
    eligible: number;
    days: { day: string; n: number }[];
  };
  who: "people" | "members";
}) {
  return (
    <>
      <div className="mg-stats">
        <Stat n={active.today} label="Active today" />
        <Stat n={active.week} label="This week" hint="Used Porchbook in the last 7 days" />
        <Stat n={active.month} label="This month" hint="In the last 30 days" />
        <div className="ui-card mg-stat">
          <span className="mg-num">{share(active.cameBack, active.eligible)}</span>
          <span className="pp-row-name">Come back</span>
          <span className="pp-row-sub">
            {active.eligible
              ? `${whole(active.cameBack)} of the ${whole(active.eligible)} ${who} who joined over a week ago were here this week`
              : `Nobody joined over a week ago yet`}
          </span>
        </div>
      </div>
      <div className="ui-card pp-card">
        <span className="pp-row-name">Active {who} per day</span>
        <BarChart points={active.days} label={`Active ${who} per day, last 30 days`} />
      </div>
    </>
  );
}

function FunnelBars({ funnel }: { funnel: Funnel }) {
  const steps = [
    { name: "Made an account", n: funnel.created },
    { name: "Confirmed their email", n: funnel.confirmed },
    { name: "Joined a church", n: funnel.joined },
    { name: "Made a first post", n: funnel.posted },
  ];
  return (
    <BarList
      label="The sign-up funnel"
      rows={steps.map((step, i) => ({
        name: step.name,
        n: step.n,
        note: i ? `(${share(step.n, funnel.created)})` : "",
      }))}
    />
  );
}

function adminWords(porch: PorchNumbers) {
  if (!porch.admins) return "No admin";
  if (porch.lead) return `Lead: ${porch.lead}`;
  return `${porch.admins} admin${porch.admins === 1 ? "" : "s"}, no Lead`;
}

/** Every porch: a table on tablets and computers; on a phone each porch is a small card. */
function PorchTable({ porches }: { porches: PorchNumbers[] }) {
  if (!porches.length)
    return (
      <EmptyNote title="No porches yet">New porches show here once they're started.</EmptyNote>
    );
  return (
    <div className="ui-card pd-table-card">
      <table className="pd-table">
        <thead>
          <tr>
            <th scope="col">Porch</th>
            <th scope="col">Members</th>
            <th scope="col">Active this week</th>
            <th scope="col">Posts</th>
            <th scope="col">Last activity</th>
            <th scope="col">Admins</th>
          </tr>
        </thead>
        <tbody>
          {porches.map((porch) => (
            <tr key={porch.id}>
              <th scope="row">
                <span className="pp-row-name">{porch.name}</span>
                <span className="pp-row-sub">
                  {kindName(porch.kind)}
                  {porch.status !== "approved"
                    ? ` · ${porch.status === "waiting" ? "waiting for approval" : porch.status}`
                    : ""}
                </span>
              </th>
              <td data-label={porch.kind === "church" ? "Members" : "Followers"}>
                {whole(porch.members)}
              </td>
              <td data-label="Active this week">{whole(porch.activeWeek)}</td>
              <td data-label="Posts">{whole(porch.posts)}</td>
              <td data-label="Last activity">
                {porch.lastActive ? dayName(porch.lastActive) : "None yet"}
              </td>
              <td data-label="Admins" className={porch.admins ? "" : "pf-no-admin"}>
                {adminWords(porch)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** What gets used, the last 30 days. */
export function UsedList({ use }: { use: UseTotals }) {
  const rows = [
    ...use.doors.map((door) => ({
      name:
        door.key === "read" ? "Read opened" : `Tour: ${USE_NAMES[door.key as UseKey] ?? door.key}`,
      n: door.n,
    })),
    { name: "Posts", n: use.posts },
    { name: "Comments", n: use.comments },
    { name: "Reactions", n: use.reactions },
    { name: "Messages (how many only)", n: use.messages },
    {
      name: "Calls answered",
      n: use.calls,
      note: use.callMinutes ? `(${whole(use.callMinutes)} min)` : "",
    },
    { name: "Porch Market posts", n: use.market },
  ];
  return (
    <div className="ui-card pp-card">
      <span className="pp-row-sub">
        The last 30 days. Tour doors and Read count once a day per phone.
      </span>
      <BarList label="What gets used, the last 30 days" rows={rows} />
    </div>
  );
}

function LimitRow({ limit }: { limit: Limit }) {
  const used =
    limit.unit === "GB"
      ? limit.used.toFixed(limit.used < 10 ? 2 : 0)
      : limit.unit === "MB"
        ? limit.used.toFixed(0)
        : whole(limit.used);
  const warn = limit.known && limit.used / limit.of >= 0.8;
  return (
    <li className="pd-limit">
      <span className="pd-head">
        <span className="pp-row-name">{limit.name}</span>
        <span className={warn ? "pd-warn" : "pp-row-sub"}>
          {limit.known
            ? `${used} of ${whole(limit.of)} ${limit.unit} (${share(limit.used, limit.of)})`
            : "Not counted"}
        </span>
      </span>
      {limit.known ? (
        <Meter
          used={limit.used}
          of={limit.of}
          label={`${limit.name}: ${used} of ${limit.of} ${limit.unit}`}
        />
      ) : null}
      <span className="pp-row-sub">
        {warn ? "Over 80%: time to plan for this. " : ""}
        {limit.note}
      </span>
    </li>
  );
}
