// R9 (22 Dec 2026): Help and FAQ, rebuilt (decision 23). Sections, a search box, short answers that
// open in place. Works signed in or out. The platform owner gets "Edit the FAQ" on the same page.
// Loads through the shared data layer (kept on the phone, retried, kind words on a problem); every
// change goes through `act` and answers.
import { useMemo, useState, type FormEvent } from "react";
import { ChevronDown, Search } from "lucide-react";
import { editFaq, loadFaq, loadFaqForOwner, type FaqItem } from "@/lib/porch/faq";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { refreshData } from "@/lib/data/store";
import { useData } from "@/lib/data/use-data";
import { act } from "@/ui/act";
import { CardShapes, Said } from "@/ui/parts";
import { HelpPage } from "./help-page";

type Faq = { owner: boolean; items: FaqItem[] };

function sectionsOf(items: FaqItem[]) {
  const order: string[] = [];
  const by = new Map<string, FaqItem[]>();
  for (const item of items) {
    if (!by.has(item.section)) {
      by.set(item.section, []);
      order.push(item.section);
    }
    by.get(item.section)?.push(item);
  }
  return order.map((section) => ({ section, items: by.get(section) ?? [] }));
}

export function FaqPage() {
  const { user, isPending } = useCurrentUserState();
  const key = isPending ? null : user ? `faq:${user.id}` : "faq:public";
  const faq = useData<Faq>(key, async () => (user ? await loadFaqForOwner() : { owner: false, items: await loadFaq() }), { phone: Boolean(user), fresh: 5 * 60_000, what: "the questions" });
  const [editing, setEditing] = useState(false);
  const [query, setQuery] = useState("");
  const items = faq.data?.items;
  const owner = Boolean(faq.data?.owner);
  const needle = query.trim().toLowerCase();
  const shown = useMemo(() => (items ?? []).filter((item) => !needle || `${item.section} ${item.question} ${item.answer}`.toLowerCase().includes(needle)), [items, needle]);
  const sections = sectionsOf(items ?? []).map((block) => block.section);
  const reload = () => void refreshData("faq:");

  return (
    <HelpPage title="Questions?">
      <p className="hp-lead">Short answers about Porchbook. Tap a question to open it.</p>
      <label className="pp-search hp-search">
        <Search size={20} aria-hidden="true" />
        <span className="sr-only">Search the questions</span>
        <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search the questions" />
      </label>

      {owner ? (
        <div className="ui-row">
          <button type="button" className={editing ? "ui-btn" : "ui-btn is-quiet"} onClick={() => setEditing((value) => !value)}>
            {editing ? "Done editing" : "Edit the FAQ"}
          </button>
        </div>
      ) : null}
      {owner && editing ? <FaqForm sections={sections} onDone={reload} /> : null}

      {!items ? (
        faq.problem ? (
          <div className="ui-card hp-card">
            <Said text={faq.problem} bad />
            <button type="button" className="ui-btn" onClick={faq.retry}>
              Try again
            </button>
          </div>
        ) : (
          <CardShapes count={3} label="Opening the questions" />
        )
      ) : !shown.length ? (
        <p className="hp-quiet">{needle ? "No question matches that. Try another word." : "No questions yet."}</p>
      ) : null}

      {sectionsOf(shown).map((block) => (
        <section key={block.section} className="hp-faq-section">
          <h2 className="hp-faq-head">{block.section}</h2>
          <div className="ui-card hp-faq-list">
            {block.items.map((item) =>
              editing ? (
                <FaqEditRow key={item.id} item={item} sections={sections} onDone={reload} />
              ) : (
                <details key={`${item.id}:${needle ? "open" : "shut"}`} className="hp-q" open={Boolean(needle)}>
                  <summary>
                    <span>{item.question}</span>
                    <ChevronDown className="hp-q-chev" size={18} aria-hidden="true" />
                  </summary>
                  <p className="hp-a">{item.answer}</p>
                  {owner && item.check ? <p className="hp-check">Marked for you to check</p> : null}
                </details>
              ),
            )}
          </div>
        </section>
      ))}
    </HelpPage>
  );
}

function FaqFields({
  id,
  sections,
  section,
  question,
  answer,
  set,
}: {
  id: string;
  sections: string[];
  section: string;
  question: string;
  answer: string;
  set: (field: "section" | "question" | "answer", value: string) => void;
}) {
  return (
    <>
      <label className="ui-label" htmlFor={`${id}-section`}>
        Section (choose one, or type a new one)
      </label>
      <input id={`${id}-section`} className="ui-field" list={`${id}-sections`} value={section} onChange={(event) => set("section", event.target.value)} />
      <datalist id={`${id}-sections`}>
        {sections.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      <label className="ui-label" htmlFor={`${id}-question`}>
        Question
      </label>
      <input id={`${id}-question`} className="ui-field" value={question} maxLength={200} onChange={(event) => set("question", event.target.value)} />
      <label className="ui-label" htmlFor={`${id}-answer`}>
        Short answer
      </label>
      <textarea id={`${id}-answer`} className="ui-field hp-answer-box" value={answer} maxLength={1200} onChange={(event) => set("answer", event.target.value)} />
    </>
  );
}

function FaqForm({ sections, onDone }: { sections: string[]; onDone: () => void }) {
  const [fields, setFields] = useState({ section: sections[0] ?? "", question: "", answer: "" });
  const [said, setSaid] = useState({ text: "", bad: false });
  const [busy, setBusy] = useState(false);
  async function add(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    const result = await act("faq:add", () => editFaq({ data: { action: "add", ...fields } }), "That didn't save. Try again.");
    setBusy(false);
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    setFields({ ...fields, question: "", answer: "" });
    setSaid({ text: "Added.", bad: false });
    onDone();
  }
  return (
    <form className="ui-card hp-form" onSubmit={add}>
      <h2 className="hp-form-title">Add a question</h2>
      <FaqFields id="faq-new" sections={sections} {...fields} set={(field, value) => setFields({ ...fields, [field]: value })} />
      <Said text={said.text} bad={said.bad} />
      <button type="submit" className="ui-btn" disabled={busy || !fields.section.trim() || !fields.question.trim() || !fields.answer.trim()}>
        {busy ? "Adding…" : "Add question"}
      </button>
    </form>
  );
}

function FaqEditRow({ item, sections, onDone }: { item: FaqItem; sections: string[]; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [fields, setFields] = useState({ section: item.section, question: item.question, answer: item.answer });
  const [confirm, setConfirm] = useState(false);
  const [said, setSaid] = useState("");
  const [busy, setBusy] = useState(false);
  async function change(action: "save" | "remove" | "up" | "down") {
    setBusy(true);
    const result = await act(`faq:${action}`, () => editFaq({ data: { action, id: item.id, ...fields, checked: action === "save" } }), "That didn't save. Try again.");
    setBusy(false);
    if (!result.ok) return setSaid(result.error);
    setSaid("");
    setOpen(false);
    onDone();
  }
  if (!open) {
    return (
      <div className="hp-edit-row">
        <span className="hp-edit-q">
          {item.question}
          {item.check ? <span className="hp-check">Marked for you to check</span> : null}
        </span>
        <button type="button" className="ui-iconbtn" aria-label={`Move up: ${item.question}`} disabled={busy} onClick={() => void change("up")}>
          ↑
        </button>
        <button type="button" className="ui-iconbtn" aria-label={`Move down: ${item.question}`} disabled={busy} onClick={() => void change("down")}>
          ↓
        </button>
        <button type="button" className="ui-btn is-quiet" onClick={() => setOpen(true)}>
          Edit
        </button>
        <Said text={said} bad />
      </div>
    );
  }
  return (
    <div className="hp-form">
      <FaqFields id={`faq-${item.id}`} sections={sections} {...fields} set={(field, value) => setFields({ ...fields, [field]: value })} />
      <Said text={said} bad />
      <div className="ui-row">
        <button type="button" className="ui-btn" disabled={busy} onClick={() => void change("save")}>
          {item.check ? "Save (checked)" : "Save"}
        </button>
        <button type="button" className="ui-btn is-quiet" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
      {confirm ? (
        <div className="ui-row">
          <span className="hp-quiet">Remove this question for everyone?</span>
          <button type="button" className="ui-btn is-danger" disabled={busy} onClick={() => void change("remove")}>
            Yes, remove
          </button>
          <button type="button" className="ui-btn is-quiet" onClick={() => setConfirm(false)}>
            Cancel
          </button>
        </div>
      ) : (
        <button type="button" className="ui-btn is-danger-text" onClick={() => setConfirm(true)}>
          Remove this question
        </button>
      )}
    </div>
  );
}
