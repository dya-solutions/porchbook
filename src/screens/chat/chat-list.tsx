// R3 (17 Dec 2026): Chat's list (design-reference/Chat.dc.html). One list for the people you message,
// your groups, your office conversations and (for leaders) Church leaders, newest first, with filter
// chips, a search, online dots and unread counts. Loads through the shared data layer (chat-data.ts),
// live on the shared clock; a problem shows kind words with Try again and is never swallowed.

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Bell, PenLine, Search, X } from "lucide-react";
import { formatWhen, type ThreadSummary } from "@/lib/porch/model";
import { statusName, type OfficeChat } from "@/lib/porch/offices";
import type { PlainGroup } from "@/lib/porch/groups";
import type { LeadersRow } from "@/lib/porch/office-desk";
import { alertPermission, enableAlerts } from "@/lib/porch/alerts";
import { onlineState, usePorch } from "@/lib/porch/presence-store";
import type { Seed } from "@/frame/frame-data";
import { act } from "@/ui/act";
import { CardShapes, Chip, Face, Loaded, Said } from "@/ui/parts";
import { useMe } from "@/screens/porch/porch-data";
import { alertsCard, useChatLists, usePeople } from "./chat-data";
import { useConnectHome } from "@/screens/connections/connect-data";
import type { ConnectionRow } from "@/lib/porch/connections";

type Filter = "all" | "people" | "groups" | "offices" | "connections";
const FILTERS: [Filter, string][] = [
  ["all", "All"],
  ["people", "People"],
  ["groups", "Groups"],
  ["offices", "Offices"],
  // 31 Dec 2026: members of other churches (Connections).
  ["connections", "Connections"],
];
const DESK_STATUS = { sent: "Sent", seen: "Seen", confirmed: "Confirmed", answered: "Answered" } as const;

type Row =
  | { kind: "person"; key: string; at: string; thread: ThreadSummary }
  | { kind: "office"; key: string; at: string; chat: OfficeChat }
  | { kind: "group"; key: string; at: string; group: PlainGroup }
  | { kind: "leaders"; key: string; at: string; leaders: LeadersRow }
  | { kind: "connection"; key: string; at: string; link: ConnectionRow };

/** "Office of the Pastor" → "Office Pastor" → "OP" on its face. */
const officeFaceName = (name: string) => name.replace(/^(the )?office of (the )?/i, "Office ");

/** A face with the green "on the porch now" dot. */
function LiveFace({ name, imageUrl, id, online }: { name: string; imageUrl?: string | null; id: string; online: boolean }) {
  return (
    <span className="ch-face">
      <Face name={name} imageUrl={imageUrl} id={id} size={48} />
      {online ? <span className="ch-dot" role="img" aria-label="On the porch now" /> : null}
    </span>
  );
}

/** A small card offering alerts, until it's closed (remembered for this person on this phone). */
function AlertsCard({ seed }: { seed: Seed }) {
  // Read after the first draw: the server can't know this phone's alert setting.
  const [permission, setPermission] = useState<ReturnType<typeof alertPermission>>("unsupported");
  const [closed, setClosed] = useState(true);
  const [said, setSaid] = useState("");
  useEffect(() => {
    setPermission(alertPermission());
    setClosed(alertsCard.closed());
  }, []);
  if (closed || permission === "unsupported" || permission === "granted") return null;
  async function turnOn() {
    setSaid("");
    const result = await act("chat:alerts", () => enableAlerts(seed), "Couldn't turn on alerts just now.");
    setPermission(alertPermission());
    if (!result.ok) setSaid(result.error);
  }
  return (
    <div className="ch-alerts">
      <Bell size={20} aria-hidden="true" />
      <div className="ch-alerts-words">
        <p>{permission === "denied" ? "Alerts are blocked. Allow them in this site's settings to hear about new messages." : "Get an alert when a message arrives."}</p>
        {permission === "default" ? (
          <button type="button" className="ui-btn is-quiet ch-alerts-on" onClick={() => void turnOn()}>
            Turn on alerts
          </button>
        ) : null}
        <Said text={said} bad />
      </div>
      <button
        type="button"
        className="ui-iconbtn"
        aria-label="Close the alerts card"
        onClick={() => {
          alertsCard.close();
          setClosed(true);
        }}
      >
        <X size={18} aria-hidden="true" />
      </button>
    </div>
  );
}

function Tag({ tone, children }: { tone: "quiet" | "green" | "accent" | "leaders"; children: string }) {
  return <span className={`ch-tag is-${tone}`}>{children}</span>;
}

function RowWords({ title, tag, last, unread }: { title: string; tag?: ReactNode; last: string; unread?: boolean }) {
  return (
    <span className="ch-words">
      <span className="ch-name">
        <span className="ch-title">{title}</span>
        {tag}
      </span>
      <span className={`ch-last${unread ? " is-unread" : ""}`}>{last}</span>
    </span>
  );
}

function When({ at, children }: { at: string; children?: ReactNode }) {
  return (
    <span className="ch-side">
      {at ? <time dateTime={at}>{formatWhen(at)}</time> : null}
      {children}
    </span>
  );
}

/** The list, with `openKey` marking the conversation open beside it on a tablet or computer. */
export function ChatList({ openKey = "" }: { openKey?: string }) {
  const me = useMe();
  usePorch(); // draws the online dots again when "on the porch now" changes
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const search = useRef<HTMLInputElement>(null);
  const lists = useChatLists(me.id, me.seed);
  const needle = query.trim().toLowerCase();
  const wantPeople = Boolean(needle) || filter === "people";
  const people = usePeople(me.id, me.seed, wantPeople);
  const connect = useConnectHome(me.id);

  const matches = (value: string) => !needle || value.toLowerCase().includes(needle);

  const rows = useMemo(() => {
    const data = lists.data;
    if (!data) return [];
    const list: Row[] = [];
    if (filter === "all" || filter === "people") {
      for (const thread of data.threads) {
        if (thread.otherUserId === me.id) continue;
        if (!matches(`${thread.otherName} ${thread.otherRole} ${thread.otherTeam} ${thread.lastBody}`)) continue;
        list.push({ kind: "person", key: `p-${thread.otherUserId}`, at: thread.lastAt, thread });
      }
    }
    if (filter === "all" || filter === "offices") {
      for (const chat of data.offices) {
        if (!matches(`${chat.title} ${chat.officeName} ${chat.roomName} ${chat.lastBody}`)) continue;
        list.push({ kind: "office", key: `o-${chat.officeKey}-${chat.room}-${chat.memberId}-${chat.href ?? ""}`, at: chat.lastAt, chat });
      }
    }
    if (filter === "all" || filter === "groups") {
      for (const group of data.groups) {
        if (!matches(`${group.name} ${group.purpose}`)) continue;
        list.push({ kind: "group", key: `g-${group.id}`, at: "", group });
      }
      if (data.leaders && matches(`Church leaders Leaders ${data.leaders.lastBody}`)) list.push({ kind: "leaders", key: "leaders", at: data.leaders.lastAt, leaders: data.leaders });
    }
    // Connections: in their own filter, and in All once there's a conversation.
    if (filter === "all" || filter === "connections") {
      for (const link of connect.data?.connections ?? []) {
        if (filter === "all" && !link.lastAt) continue;
        if (!matches(`${link.name} ${link.username} ${link.church} ${link.lastBody}`)) continue;
        list.push({ kind: "connection", key: `c-${link.username.toLowerCase()}`, at: link.lastAt, link });
      }
    }
    // Newest conversations first; groups (no time of their own here) after them.
    return list.sort((a, b) => (b.at || "").localeCompare(a.at || ""));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lists.data, connect.data, filter, needle, me.id]);

  const chatted = new Set((lists.data?.threads ?? []).map((thread) => thread.otherUserId));
  const others =
    wantPeople && (filter === "all" || filter === "people")
      ? (people.data ?? [])
          .filter((person) => person.userId !== me.id && !chatted.has(person.userId))
          .filter((person) => matches(`${person.displayName} ${person.role} ${person.team}`))
          .sort((a, b) => a.displayName.localeCompare(b.displayName))
      : [];

  const emptyWords = needle
    ? "No one matches that."
    : filter === "groups"
      ? "You're not in a group yet. A group leader can add you."
      : filter === "offices"
        ? "No office conversations yet. Write to an office from the Offices tab."
        : filter === "connections"
          ? connect.data?.why
            ? connect.data.whyWords
            : "No connections yet. Find someone by their username in Connections."
          : "No conversations yet. Tap the pen to message someone in your church.";

  return (
    <div className="ch-list">
      <div className="ch-list-top">
        <div className="ch-row">
          <h1 className="ch-heading">Chat</h1>
          <button
            type="button"
            className="ui-iconbtn ch-pen"
            aria-label="New message"
            onClick={() => {
              setFilter("people");
              search.current?.focus();
            }}
          >
            <PenLine size={20} aria-hidden="true" />
          </button>
        </div>
        <label className="ch-search">
          <span className="sr-only">Search your chats and church</span>
          <Search size={18} aria-hidden="true" />
          <input ref={search} type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search your chats and church" />
        </label>
        <div className="ui-chips" role="group" aria-label="Show">
          {FILTERS.map(([value, label]) => (
            <Chip key={value} on={filter === value} onClick={() => setFilter(value)}>
              {label}
            </Chip>
          ))}
        </div>
        <AlertsCard seed={me.seed} />
      </div>

      <Loaded state={lists} shapes={<CardShapes count={4} label="Opening your chats" />}>
        {() => (
          <nav className="ch-rows" aria-label="Your chats">
            {filter === "connections" ? (
              <Link to="/connections" search={(connect.data?.incoming.length ? { tab: "requests" } : {}) as never} className="ch-item cx-chat-link">
                <Face name="Connections" id="connections" size={48} />
                <RowWords
                  title="Connections"
                  tag={connect.data?.incoming.length ? <Tag tone="accent">{`${connect.data.incoming.length} waiting`}</Tag> : undefined}
                  last={connect.data?.incoming.length ? "Requests are waiting for your answer" : "Requests, find people, privacy"}
                  unread={Boolean(connect.data?.incoming.length)}
                />
              </Link>
            ) : null}
            {rows.map((row) => {
              if (row.kind === "connection") {
                const link = row.link;
                return (
                  <Link key={row.key} to="/connections/$username" params={{ username: link.username }} className="ch-item" aria-current={openKey === row.key ? "page" : undefined}>
                    <Face name={link.name.replace(/^@/, "")} id={`cx-${link.username}`} size={48} />
                    <RowWords
                      title={link.name}
                      tag={<Tag tone="quiet">Connection</Tag>}
                      last={link.available ? (link.lastBody ? `${link.lastMine ? "You: " : ""}${link.lastBody}` : link.church || "Say hello") : "Unavailable for now"}
                      unread={link.unread > 0}
                    />
                    <When at={link.lastAt}>
                      {link.unread > 0 ? (
                        <span className="ch-count" aria-label={`${link.unread} unread`}>
                          {link.unread > 9 ? "9+" : link.unread}
                        </span>
                      ) : null}
                    </When>
                  </Link>
                );
              }
              if (row.kind === "person") {
                const thread = row.thread;
                return (
                  <Link key={row.key} to="/messages/$userId" params={{ userId: thread.otherUserId }} className="ch-item" aria-current={openKey === row.key ? "page" : undefined}>
                    <LiveFace name={thread.otherName} imageUrl={thread.otherImage} id={thread.otherUserId} online={onlineState(thread.otherUserId) !== null} />
                    <RowWords title={thread.otherName} last={thread.lastMine ? `You: ${thread.lastBody}` : thread.lastBody} unread={thread.unread > 0} />
                    <When at={thread.lastAt}>
                      {thread.unread > 0 ? (
                        <span className="ch-count" aria-label={`${thread.unread} unread`}>
                          {thread.unread > 9 ? "9+" : thread.unread}
                        </span>
                      ) : null}
                    </When>
                  </Link>
                );
              }
              if (row.kind === "office" && row.chat.href) {
                // The new offices: my requests (with their status) and my team chats.
                const chat = row.chat;
                return (
                  <a key={row.key} href={chat.href} className="ch-item">
                    <Face name={officeFaceName(chat.officeName)} id={`office-${chat.officeKey}`} size={48} />
                    <RowWords title={chat.title} tag={<Tag tone={chat.team ? "accent" : "green"}>{chat.team ? "Team" : "Office"}</Tag>} last={`${chat.team ? "" : `${chat.roomName}: `}${chat.lastBody}`} unread={chat.waiting} />
                    <When at={chat.lastAt}>{chat.deskStatus ? <Tag tone={chat.deskStatus === "sent" ? "quiet" : "green"}>{DESK_STATUS[chat.deskStatus]}</Tag> : null}</When>
                  </a>
                );
              }
              if (row.kind === "office") {
                const chat = row.chat;
                return (
                  <Link key={row.key} to="/offices/$officeKey" params={{ officeKey: chat.officeKey }} search={{ member: chat.memberId, room: chat.room } as never} className="ch-item">
                    {chat.asHead ? (
                      <LiveFace name={chat.title} id={chat.memberId} online={onlineState(chat.memberId) !== null} />
                    ) : (
                      <Face name={officeFaceName(chat.officeName)} id={`office-${chat.officeKey}`} size={48} />
                    )}
                    <RowWords title={chat.title} tag={<Tag tone="green">Office</Tag>} last={`${chat.asHead ? `${chat.officeName} · ` : ""}${chat.roomName}: ${chat.lastBody}`} unread={chat.waiting} />
                    <When at={chat.lastAt}>{chat.room !== "official" ? <Tag tone={chat.status === "open" ? "quiet" : "green"}>{statusName(chat.status)}</Tag> : null}</When>
                  </Link>
                );
              }
              if (row.kind === "leaders") {
                return (
                  <a key={row.key} href="/leaders" className="ch-item">
                    <Face name="Church leaders" id="church-leaders" size={48} />
                    <RowWords title="Church leaders" tag={<Tag tone="leaders">Leaders</Tag>} last={row.leaders.lastBody} unread={row.leaders.waiting} />
                    <When at={row.leaders.lastAt} />
                  </a>
                );
              }
              const group = row.group;
              return (
                <Link key={row.key} to="/groups/$groupId" params={{ groupId: String(group.id) }} className="ch-item" aria-current={openKey === row.key ? "page" : undefined}>
                  <Face name={group.name} id={`group-${group.id}`} size={48} />
                  <RowWords title={group.name} tag={<Tag tone="quiet">Group</Tag>} last={group.purpose || `${group.members} ${group.members === 1 ? "member" : "members"} · led by ${group.ownerName}`} />
                </Link>
              );
            })}

            {others.length ? <p className="ch-section">Everyone in your church</p> : null}
            {others.map((person) => (
              <Link key={person.userId} to="/messages/$userId" params={{ userId: person.userId }} className="ch-item">
                <LiveFace name={person.displayName} imageUrl={person.imageUrl} id={person.userId} online={onlineState(person.userId) !== null} />
                <RowWords title={person.displayName} last={[person.role, person.team].filter(Boolean).join(" · ") || "New message"} />
              </Link>
            ))}
            {wantPeople && people.status === "problem" ? <Said text={people.problem ?? "Couldn't load the people in your church."} bad /> : null}

            {rows.length === 0 && others.length === 0 && !(wantPeople && people.status === "loading") ? <p className="ch-empty">{emptyWords}</p> : null}
          </nav>
        )}
      </Loaded>
    </div>
  );
}
