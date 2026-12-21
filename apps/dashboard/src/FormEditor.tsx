import { useState, type ReactNode } from "react";
import type { FormQuestion, FormSettings } from "@laurels/shared";
import { api, type Project } from "./lib.ts";

function Section({ title, hint, open, children }: { title: string; hint?: string; open?: boolean; children: ReactNode }) {
  return (
    <details className="fe-section" open={open}>
      <summary>
        <span>{title}</span>
        {hint && <span className="muted small">{hint}</span>}
      </summary>
      <div className="stack">{children}</div>
    </details>
  );
}

function Toggle({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{children}</span>
    </label>
  );
}

const newId = () => Math.random().toString(36).slice(2, 10);

/** Everything about the collection form: its pages, questions, fields, consent and behaviour. */
export function FormEditor({ project, onSaved }: { project: Project; onSaved: (p: Project) => void }) {
  const [form, setForm] = useState<FormSettings>(project.settings.form);
  const [tags, setTags] = useState(project.settings.form.autoTags.join(", "));
  const [saved, setSaved] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof FormSettings>(k: K, v: FormSettings[K]) => {
    setForm((s) => ({ ...s, [k]: v }));
    setSaved(false);
  };
  const patch = <K extends "welcome" | "privateFeedback" | "fields">(k: K, v: Partial<FormSettings[K]>) => set(k, { ...form[k], ...v });
  const setQuestion = (i: number, v: Partial<FormQuestion>) => set("questions", form.questions.map((q, n) => (n === i ? { ...q, ...v } : q)));

  async function save() {
    setError(null);
    const autoTags = tags
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 5);
    try {
      const updated = await api<Project>(`/projects/${project.id}`, { method: "PATCH", body: { settings: { form: { ...form, autoTags, questions: form.questions.filter((q) => q.prompt.trim()) } } } });
      onSaved(updated);
      setForm(updated.settings.form);
      setSaved(true);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <aside className="card settings form-editor">
      <div className="card-title">
        <h2>Collection form</h2>
        {form.paused && <span className="status hidden">Paused</span>}
      </div>

      <Section title="Welcome page" hint={form.welcome.enabled ? "On" : "Off"}>
        <Toggle checked={form.welcome.enabled} onChange={(v) => patch("welcome", { enabled: v })}>Show a welcome page first</Toggle>
        {form.welcome.enabled && (
          <>
            <label className="field">
              <span>Title</span>
              <input value={form.welcome.title} maxLength={120} onChange={(e) => patch("welcome", { title: e.target.value })} />
            </label>
            <label className="field">
              <span>Message</span>
              <textarea value={form.welcome.message} maxLength={600} rows={3} onChange={(e) => patch("welcome", { message: e.target.value })} />
            </label>
          </>
        )}
      </Section>

      <Section title="Rating" hint={form.askRating ? (form.privateFeedback.enabled ? `${form.privateFeedback.below}★ or less goes private` : "On") : "Off"}>
        <Toggle checked={form.askRating} onChange={(v) => set("askRating", v)}>Ask for a star rating</Toggle>
        {form.askRating && (
          <>
            <Toggle checked={form.privateFeedback.enabled} onChange={(v) => patch("privateFeedback", { enabled: v })}>
              Send low ratings to private feedback instead of the wall
            </Toggle>
            {form.privateFeedback.enabled && (
              <>
                <label className="field">
                  <span>Private when the rating is</span>
                  <select value={form.privateFeedback.below} onChange={(e) => patch("privateFeedback", { below: Number(e.target.value) })}>
                    {[1, 2, 3, 4].map((n) => (
                      <option key={n} value={n}>{n === 1 ? "1 star" : `${n} stars or fewer`}</option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>Private feedback title</span>
                  <input value={form.privateFeedback.title} maxLength={120} onChange={(e) => patch("privateFeedback", { title: e.target.value })} />
                </label>
                <label className="field">
                  <span>Private feedback message</span>
                  <textarea value={form.privateFeedback.message} maxLength={500} rows={2} onChange={(e) => patch("privateFeedback", { message: e.target.value })} />
                </label>
              </>
            )}
          </>
        )}
      </Section>

      <Section title="Main question" open>
        <label className="field">
          <span>Heading</span>
          <input value={form.heading} maxLength={120} onChange={(e) => set("heading", e.target.value)} />
        </label>
        <label className="field">
          <span>Question</span>
          <textarea value={form.prompt} maxLength={500} rows={3} onChange={(e) => set("prompt", e.target.value)} />
        </label>
        <label className="field">
          <span>Tip under the answer box</span>
          <textarea value={form.tip} maxLength={300} rows={2} placeholder="Leave empty to hide" onChange={(e) => set("tip", e.target.value)} />
        </label>
        <Toggle checked={form.askVideo} onChange={(v) => set("askVideo", v)}>Allow video (recorded or a YouTube/Loom link)</Toggle>
      </Section>

      <Section title="Extra questions" hint={`${form.questions.length} of 5`}>
        <p className="muted small">Each gets its own page after the main question. Answers show in your inbox, not on the wall.</p>
        {form.questions.map((q, i) => (
          <div className="fe-question" key={q.id}>
            <label className="field">
              <span>Question {i + 2}</span>
              <input value={q.prompt} maxLength={200} placeholder="What were you using before?" onChange={(e) => setQuestion(i, { prompt: e.target.value })} />
            </label>
            <label className="field">
              <span>Tip <span className="muted">(optional)</span></span>
              <input value={q.tip} maxLength={300} onChange={(e) => setQuestion(i, { tip: e.target.value })} />
            </label>
            <div className="row-buttons">
              <Toggle checked={q.required} onChange={(v) => setQuestion(i, { required: v })}>Required</Toggle>
              <span className="spacer" />
              <button className="btn ghost small danger" onClick={() => set("questions", form.questions.filter((_, n) => n !== i))}>Remove</button>
            </div>
          </div>
        ))}
        {form.questions.length < 5 && (
          <button className="btn secondary small" onClick={() => set("questions", [...form.questions, { id: newId(), prompt: "", tip: "", required: false }])}>
            + Add a question
          </button>
        )}
      </Section>

      <Section title="About you">
        <p className="muted small">Name and email are always asked. Email is never shown publicly.</p>
        <Toggle checked={form.fields.role} onChange={(v) => patch("fields", { role: v })}>Role</Toggle>
        <Toggle checked={form.fields.company} onChange={(v) => patch("fields", { company: v })}>Company</Toggle>
        <Toggle checked={form.fields.photo} onChange={(v) => patch("fields", { photo: v })}>Photo (needs storage)</Toggle>
        <Toggle checked={form.fields.website} onChange={(v) => patch("fields", { website: v })}>Website</Toggle>
        <Toggle checked={form.fields.x} onChange={(v) => patch("fields", { x: v })}>X username</Toggle>
        <Toggle checked={form.fields.linkedin} onChange={(v) => patch("fields", { linkedin: v })}>LinkedIn profile</Toggle>
      </Section>

      <Section title="Permission to share" hint={form.consent === "choice" ? "Three choices" : "One checkbox"}>
        <label className="check">
          <input type="radio" name="consent" checked={form.consent === "simple"} onChange={() => set("consent", "simple")} />
          <span>One checkbox: “You may share this”</span>
        </label>
        <label className="check">
          <input type="radio" name="consent" checked={form.consent === "choice"} onChange={() => set("consent", "choice")} />
          <span>Let them choose: with their name, without it, or private</span>
        </label>
      </Section>

      <Section title="After they send it">
        <label className="field">
          <span>Thank-you message</span>
          <input value={form.thankYou} maxLength={300} onChange={(e) => set("thankYou", e.target.value)} />
        </label>
        <Toggle checked={form.confirmationEmail} onChange={(v) => set("confirmationEmail", v)}>
          Email them a thank-you (uses your email allowance)
        </Toggle>
        <Toggle checked={form.autoApprove} onChange={(v) => set("autoApprove", v)}>Approve automatically (they go straight on the wall)</Toggle>
        <label className="field">
          <span>Tag them automatically</span>
          <input
            value={tags}
            placeholder="launch, website"
            onChange={(e) => {
              setTags(e.target.value);
              setSaved(false);
            }}
          />
        </label>
        <Toggle checked={form.paused} onChange={(v) => set("paused", v)}>Pause the form (stop taking new testimonials)</Toggle>
      </Section>

      {error && <div className="alert">{error}</div>}
      <button className="btn wide" onClick={save} disabled={saved}>{saved ? "Saved" : "Save form"}</button>
    </aside>
  );
}
