// 31 Dec 2026 (JT): a small dashboard for a church's Lead admin (Manage → Overview): their own church's
// numbers only, the last 30 days. Numbers only: never anyone's messages or private content. The server
// checks it's the Lead admin and reads through the database lock, so only this church's rows come back.
import { useData } from "@/lib/data/use-data";
import { churchNumbers } from "@/lib/porch/activity";
import { BarChart } from "@/ui/chart";
import { CardShapes, Loaded } from "@/ui/parts";
import { useMe } from "@/screens/porch/porch-data";
import { ActiveNumbers, UsedList } from "@/screens/platform/dashboard";

export function ChurchNumbers() {
  const me = useMe();
  const state = useData(me.id ? `manage:numbers:${me.id}` : null, () => churchNumbers(), { live: 300_000, liveHidden: 0, what: "your church's numbers" });
  return (
    <section className="pd-board mg-numbers" aria-label="Your church's numbers">
      <p className="ui-label pp-group">Your church&apos;s numbers</p>
      <Loaded state={state} shapes={<CardShapes count={2} label="Counting your church's numbers" />}>
        {(data) =>
          !data.ok ? (
            <p className="pp-hint">{data.error}</p>
          ) : (
            <>
              <p className="pp-hint">Only you see these: numbers for {data.name}, never what anyone wrote. Days are UTC days.</p>
              <ActiveNumbers active={data.active} who="members" />
              <div className="ui-card pp-card">
                <span className="pp-row-name">New members per day</span>
                <BarChart points={data.joined} label="New members per day, last 30 days" />
              </div>
              <UsedList use={data.use} />
            </>
          )
        }
      </Loaded>
    </section>
  );
}
