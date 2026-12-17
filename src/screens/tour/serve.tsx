// R5 (18 Dec 2026): Serve, written fresh as its own page (/next/serve). The volunteer form (every
// word church-editable, as before); founders download everyone's forms as a PDF ("Volunteers").

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Download } from "lucide-react";
import { W } from "@/components/porch/words";
import { setData } from "@/lib/data/store";
import { downloadServe, saveServe, SERVE_DEPARTMENTS, SERVE_SPAN, type ServeForm } from "@/lib/porch/serve";
import { act } from "@/ui/act";
import { CardShapes, Loaded, Said } from "@/ui/parts";
import { savePdf } from "@/ui/save-file";
import { useMe } from "@/screens/porch/porch-data";
import { useServe } from "./tour-data";

type ServePage = { founder: boolean; sent: boolean; form: ServeForm };

export function ServeScreen() {
  const me = useMe();
  const serve = useServe(me.id, me.seed);
  return (
    <div className="pp-column tr-serve">
      <h1 className="pp-h1">
        <W k="serve.title">Serve</W>
      </h1>
      <p className="tr-serve-church">
        <W k="serve.subtitle">Phaneroo Ministries Mbarara</W>
      </p>
      <p className="pp-lead">
        <W k="serve.intro">Welcome aboard to serve with us in Phaneroo Mbarara. Kindly fill in the form below.</W>
      </p>
      <Loaded state={serve} shapes={<CardShapes count={3} label="Opening the Serve form" />}>
        {(page) => <Form page={page} me={me.id} />}
      </Loaded>
    </div>
  );
}

function Form({ page, me }: { page: ServePage; me: string }) {
  const seed = useMe().seed;
  const [form, setForm] = useState<ServeForm>(page.form);
  const [said, setSaid] = useState({ text: "", bad: false });
  const [busy, setBusy] = useState(false);
  // A fresher copy from the server (another phone) fills the form only while nothing is being typed.
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    if (!touched) setForm(page.form);
  }, [page.form, touched]);

  function set<K extends keyof ServeForm>(key: K, value: ServeForm[K]) {
    setTouched(true);
    setForm((now) => ({ ...now, [key]: value }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setSaid({ text: "", bad: false });
    const result = await act("serve:send", () => saveServe({ data: { ...seed, form } }), "The form didn't send. Try again.");
    setBusy(false);
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    setTouched(false);
    setData<ServePage>(`tour:serve:${me}`, (old) => ({ founder: old?.founder ?? false, sent: true, form }));
    setSaid({ text: "Sent. The induction date will be shared with you. It is at Global High School Grounds, Mbarara.", bad: false });
  }

  async function download() {
    setBusy(true);
    const result = await act("serve:download", () => downloadServe({ data: seed }), "Couldn't make the list. Try again.");
    setBusy(false);
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    savePdf(result.pdf, result.filename);
  }

  return (
    <form className="ui-card pp-card tr-form tr-serve-form" onSubmit={(event) => void submit(event)}>
      {page.sent ? (
        <p className="ui-said">
          <W k="serve.sent">You have already sent this. Submit again if you need to correct it.</W>
        </p>
      ) : null}
      {page.founder ? (
        <button type="button" className="ui-btn is-quiet" disabled={busy} onClick={() => void download()}>
          <Download size={18} aria-hidden="true" />
          <W k="serve.volunteers">Volunteers</W>
        </button>
      ) : null}
      <div className="tr-grid">
        <Field k="serve.first-name" label="First name">
          <input className="ui-field" value={form.firstName} maxLength={40} autoComplete="given-name" onChange={(e) => set("firstName", e.target.value)} />
        </Field>
        <Field k="serve.last-name" label="Last name">
          <input className="ui-field" value={form.lastName} maxLength={40} autoComplete="family-name" onChange={(e) => set("lastName", e.target.value)} />
        </Field>
        <Field k="serve.phone" label="Phone">
          <input className="ui-field" value={form.phone} inputMode="tel" placeholder="+256" maxLength={20} autoComplete="tel" onChange={(e) => set("phone", e.target.value)} />
        </Field>
        <Field k="serve.email" label="Email">
          <input className="ui-field" value={form.email} inputMode="email" maxLength={120} autoComplete="email" onChange={(e) => set("email", e.target.value)} />
        </Field>
        <Field k="serve.gender" label="Gender">
          <Choose value={form.gender} options={["Female", "Male"]} onChange={(v) => set("gender", v)} />
        </Field>
        <Field k="serve.date-of-birth" label="Date of birth">
          <input className="ui-field" type="date" value={form.bornOn} onChange={(e) => set("bornOn", e.target.value)} />
        </Field>
        <Field k="serve.city" label="City" wide>
          <input className="ui-field" value={form.city} maxLength={80} onChange={(e) => set("city", e.target.value)} />
        </Field>
        <Field k="serve.have-you-attended-discipleship" label="Have you attended discipleship?">
          <Choose value={form.discipleship} options={["Yes", "Not yet"]} onChange={(v) => set("discipleship", v)} />
        </Field>
        <Field k="serve.how-long-in-the-ministry" label="How long in the ministry?">
          <Choose value={form.howLong} options={SERVE_SPAN} onChange={(v) => set("howLong", v)} />
        </Field>
        <Field k="serve.i-would-like-to-serve-in" label="I would like to serve in" wide>
          <Choose value={form.department} options={SERVE_DEPARTMENTS} onChange={(v) => set("department", v)} />
        </Field>
        <Field k="serve.do-you-already-serve-in-a-department" label="Do you already serve in a department?">
          <Choose value={form.servesElsewhere} options={["No", "Yes"]} onChange={(v) => set("servesElsewhere", v)} />
        </Field>
        {form.servesElsewhere === "Yes" ? (
          <Field k="serve.which-one" label="Which one?">
            <input className="ui-field" value={form.elsewhere} maxLength={80} onChange={(e) => set("elsewhere", e.target.value)} />
          </Field>
        ) : null}
        <Field k="serve.profession" label="Profession">
          <input className="ui-field" value={form.profession} maxLength={80} onChange={(e) => set("profession", e.target.value)} />
        </Field>
        <Field k="serve.professional-skills" label="Professional skills" wide>
          <input className="ui-field" value={form.skills} maxLength={240} onChange={(e) => set("skills", e.target.value)} />
        </Field>
        <Field k="serve.i-consent" label="I consent">
          <Choose value={form.consent} options={["Yes", "No"]} onChange={(v) => set("consent", v)} />
        </Field>
      </div>
      <Said text={said.text} bad={said.bad} />
      <button type="submit" className="ui-btn" disabled={busy}>
        {busy ? "Sending…" : <W k="serve.submit">Submit</W>}
      </button>
    </form>
  );
}

function Field({ k, label, wide = false, children }: { k: string; label: string; wide?: boolean; children: ReactNode }) {
  return (
    <label className={`pp-field${wide ? " is-wide" : ""}`}>
      <span className="ui-label">
        <W k={k}>{label}</W>
      </span>
      {children}
    </label>
  );
}

function Choose({ value, options, onChange }: { value: string; options: readonly string[]; onChange: (value: string) => void }) {
  return (
    <select className="ui-field" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Choose</option>
      {options.map((item) => (
        <option key={item}>{item}</option>
      ))}
    </select>
  );
}
