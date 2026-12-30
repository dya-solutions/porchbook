// 24 Dec 2026 (JT): Manage → Tour → Porch Market. The Lead admin chooses the ONE office that handles
// Market problems, edits the church's Market rules, and switches the door on (not possible without an
// office: the server refuses too). Switching it off hides the door; nothing is deleted.

import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { saveMarketSettings, DEFAULT_RULES } from "@/lib/porch/market";
import { reloadPorchLook } from "@/frame/look";
import { act } from "@/ui/act";
import { CardShapes, EmptyNote, Loaded, Said } from "@/ui/parts";
import { useMe } from "@/screens/porch/porch-data";
import { freshenMarket, useMarketOverview, useMarketSettings } from "@/screens/tour/market-data";
import { ToSection } from "./manage";

export function MarketSettingsPanel() {
  const me = useMe();
  const settings = useMarketSettings(me.id);
  return (
    <>
      <ToSection section="tour" className="po-link is-strong">
        ‹ Back to the Tour doors
      </ToSection>
      <h2 className="pp-h2">Porch Market</h2>
      <p className="pp-lead">
        A Tour door where your members support each other: who does what, things for sale or on offer, things they&apos;re looking for, and jobs. Only your church&apos;s members see it: not other churches, not your branches or main church.
      </p>
      <Loaded state={settings} shapes={<CardShapes count={2} label="Opening Porch Market settings" />}>
        {(data) => (data.ok ? <Form data={data} /> : <EmptyNote title="Only the Lead admin can change Porch Market">{data.error}</EmptyNote>)}
      </Loaded>
    </>
  );
}

type Settings = { on: boolean; officeKey: string; rules: string; offices: { key: string; name: string }[] };

function Form({ data }: { data: Settings }) {
  const [officeKey, setOfficeKey] = useState(data.officeKey);
  const [rules, setRules] = useState(data.rules);
  const [on, setOn] = useState(data.on);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState({ text: "", bad: false });
  useEffect(() => setOn(data.on), [data.on]);

  async function save(nextOn: boolean) {
    setBusy(true);
    setSaid({ text: "", bad: false });
    const result = await act("manage:market", () => saveMarketSettings({ data: { on: nextOn, officeKey, rules } }), "That didn't save. Try again.");
    setBusy(false);
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    setOn(nextOn);
    freshenMarket();
    reloadPorchLook();
    setSaid({ text: nextOn ? "Porch Market is on. Members see its door on the Tour." : "Saved. Porch Market is off: members don't see its door.", bad: false });
  }

  if (!data.offices.length) {
    return (
      <EmptyNote title="Make an office first" action={<ToSection section="offices" className="ui-btn">Go to Offices</ToSection>}>
        Market problems go to one office you choose (for example a Welfare office). Your church has no offices yet.
      </EmptyNote>
    );
  }
  return (
    <div className="ui-card pp-card mk-settings">
      <label className="pp-field">
        <span className="ui-label">The office that handles Market problems</span>
        <select className="ui-field" value={officeKey} onChange={(event) => setOfficeKey(event.target.value)}>
          <option value="">Choose an office</option>
          {data.offices.map((office) => (
            <option key={office.key} value={office.key}>
              {office.name}
            </option>
          ))}
        </select>
        <span className="pp-hint">Reports go to its requests inbox. Its team can contact both people, hide a post, and mark a report settled.</span>
      </label>
      <label className="pp-field">
        <span className="ui-label">Your church&apos;s Market rules</span>
        <textarea className="ui-field mk-rules-edit" rows={9} maxLength={3000} value={rules} onChange={(event) => setRules(event.target.value)} />
        <span className="pp-actions">
          <span className="pp-hint">Members tick &quot;I agree to the Market rules&quot; before their first post.</span>
          {rules !== DEFAULT_RULES ? (
            <button type="button" className="po-link" onClick={() => setRules(DEFAULT_RULES)}>
              Use the usual rules
            </button>
          ) : null}
        </span>
      </label>
      <Said text={said.text} bad={said.bad} />
      <div className="pp-actions">
        {on ? (
          <>
            <button type="button" className="ui-btn" disabled={busy || !officeKey} onClick={() => void save(true)}>
              {busy ? "Saving…" : "Save"}
            </button>
            <button type="button" className="ui-btn is-quiet" disabled={busy} onClick={() => void save(false)}>
              Switch it off
            </button>
          </>
        ) : (
          <button type="button" className="ui-btn" disabled={busy || !officeKey} onClick={() => void save(true)}>
            {busy ? "Saving…" : officeKey ? "Switch Porch Market on" : "Choose an office to switch it on"}
          </button>
        )}
      </div>
      {on ? (
        <Link to={"/market" as never} className="po-link">
          Open Porch Market
        </Link>
      ) : null}
    </div>
  );
}

/** Manage → Overview: Market activity, while it's on (numbers only). */
export function MarketStat() {
  const me = useMe();
  const overview = useMarketOverview(me.id);
  const data = overview.data;
  if (!data?.ok || !data.on) return null;
  return (
    <Link to={"/market" as never} search={(data.openReports ? { tab: "reports" } : {}) as never} className="ui-card mg-stat">
      <span className={`mg-num${data.openReports ? " is-alert" : ""}`}>{data.postsThisWeek}</span>
      <span className="pp-row-name">Market posts this week</span>
      <span className="pp-row-sub">{data.openReports ? `${data.openReports} open ${data.openReports === 1 ? "report" : "reports"} for the ${data.officeName}` : "No open reports"}</span>
    </Link>
  );
}
