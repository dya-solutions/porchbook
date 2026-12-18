// R6 (18 Dec 2026): the Church leaders chat (/leaders), written fresh: every office Head and the Lead
// admins, kept fresh by the shared clock every 15 seconds while it's on screen. Opened from Chat.

import { useState } from "react";
import { setData } from "@/lib/data/store";
import { useData } from "@/lib/data/use-data";
import { leadersChat } from "@/lib/porch/office-desk";
import { act } from "@/ui/act";
import { CardShapes, EmptyNote, Face, Loaded } from "@/ui/parts";
import { useMe } from "@/screens/porch/porch-data";
import { OfficeHead, Thread, WriteBox, useWritingPage } from "./office-parts";

export function LeadersChat() {
  useWritingPage();
  const me = useMe();
  const dataKey = `leaders:chat:${me.id}`;
  const chat = useData(me.id ? dataKey : null, () => leadersChat({ data: { body: "" } }), { live: 15_000, what: "the Church leaders chat" });
  const [showPeople, setShowPeople] = useState(false);
  const leaders = chat.data?.ok ? chat.data.leaders : [];
  return (
    <div className="pp-column of-page">
      <OfficeHead title="Church leaders" back={{ to: "/messages" }}>
        <p className="pp-lead">A private chat for the heads of every office and the Lead admins. People join when they become a head and leave when they stop, by themselves.</p>
      </OfficeHead>
      {leaders.length ? (
        <button type="button" className="pp-link of-start" aria-expanded={showPeople} onClick={() => setShowPeople(!showPeople)}>
          {showPeople ? "Hide who's here" : `Who's here (${leaders.length})`}
        </button>
      ) : null}
      {showPeople ? (
        <ul className="ui-card pp-list">
          {leaders.map((l) => (
            <li key={l.userId} className="pp-row">
              <Face name={l.name} id={l.userId} imageUrl={l.image} size={36} />
              <span className="pp-row-words">
                <span className="pp-row-name">{l.name}</span>
                <span className="pp-row-sub">{l.roles.join(" · ")}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      <Loaded state={chat} shapes={<CardShapes count={3} label="Opening the Church leaders chat" />}>
        {(data) =>
          data.ok ? (
            <>
              <Thread scroll messages={data.messages} empty="No messages yet. Say hello to the other leaders." />
              <WriteBox
                label="Message the leaders"
                placeholder="Message the leaders…"
                send={async (body) => {
                  const result = await act("leaders:send", () => leadersChat({ data: { body } }), "That didn't send. Try again.");
                  if (!result.ok) return result.error;
                  setData(dataKey, () => result);
                  return "";
                }}
              />
            </>
          ) : (
            <EmptyNote title="This chat is for your church's leaders">{data.error}</EmptyNote>
          )
        }
      </Loaded>
    </div>
  );
}
