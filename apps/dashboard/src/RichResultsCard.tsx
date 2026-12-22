import { useEffect, useMemo, useState } from "react";
import { countsForRichResults, ratingSummary, type RichResultsSettings, type SOFTWARE_CATEGORIES } from "@laurels/shared";
import { api, useUnsaved, type AppConfig, type InboxItem, type Project } from "./lib.ts";
import { External } from "./icons.tsx";
import { useSmooth } from "./motion.tsx";

const CATEGORY_NAMES: Record<(typeof SOFTWARE_CATEGORIES)[number], string> = {
  BusinessApplication: "Business",
  DeveloperApplication: "Developer tools",
  DesignApplication: "Design",
  EducationalApplication: "Education",
  FinanceApplication: "Finance",
  HealthApplication: "Health",
  LifestyleApplication: "Lifestyle",
  CommunicationApplication: "Communication",
  MultimediaApplication: "Photo, video and audio",
  SecurityApplication: "Security",
  UtilitiesApplication: "Utilities",
  GameApplication: "Games",
  EntertainmentApplication: "Entertainment",
  ShoppingApplication: "Shopping",
  TravelApplication: "Travel",
  SportsApplication: "Sports",
  SocialNetworkingApplication: "Social",
  BrowserApplication: "Browser",
  HomeApplication: "Home",
  ReferenceApplication: "Reference",
};

/** Star ratings next to the wall page in Google results. */
export function RichResultsCard({ project, config, onSaved }: { project: Project; config: AppConfig; onSaved: (p: Project) => void }) {
  const [smooth] = useSmooth();
  const [rich, setRich] = useState<RichResultsSettings>(project.settings.richResults);
  const [all, setAll] = useState<InboxItem[] | null>(null);
  const [saved, setSaved] = useState(true);
  useUnsaved(!saved);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Every testimonial and private feedback, to show the rating Google will get.
    api<InboxItem[]>(`/projects/${project.id}/testimonials`).then(setAll).catch(() => setAll([]));
  }, [project.id]);

  const summary = useMemo(() => ratingSummary((all ?? []).filter(countsForRichResults)), [all]);
  const set = <K extends keyof RichResultsSettings>(k: K, v: RichResultsSettings[K]) => {
    setRich((r) => ({ ...r, [k]: v }));
    setSaved(false);
  };

  async function save() {
    setError(null);
    try {
      onSaved(await api<Project>(`/projects/${project.id}`, { method: "PATCH", body: { settings: { richResults: rich } } }));
      setSaved(true);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const wallUrl = `${config.publicUrl}/w/${project.slug}`;
  const isPublic = /^https:\/\//.test(config.publicUrl) && !/\/\/(localhost|127\.0\.0\.1)/.test(config.publicUrl);

  return (
    <section ref={smooth} className="card stack rich-results">
      <div className="card-title">
        <h2>Stars in Google results</h2>
        <span className={`status ${rich.type === "off" ? "hidden" : "approved"}`}>{rich.type === "off" ? "Off" : "On"}</span>
      </div>
      <p className="muted small">
        Your wall page can tell Google its average rating, so Google may show stars next to it in search results. Google decides whether
        to show them.
      </p>
      <label className="field">
        <span>What are your testimonials about?</span>
        <select value={rich.type} onChange={(e) => set("type", e.target.value as RichResultsSettings["type"])}>
          <option value="off">Off: don't tell Google</option>
          <option value="product">A product</option>
          <option value="software">Software: an app or online service</option>
        </select>
      </label>
      <p className="muted small">
        Not for a company or local business as a whole: Google doesn't show stars when a business collects reviews about itself.
      </p>

      {rich.type !== "off" && (
        <>
          <label className="field">
            <span>Name</span>
            <input value={rich.name} maxLength={120} placeholder={project.name} onChange={(e) => set("name", e.target.value)} />
          </label>
          {rich.type === "software" && (
            <>
              <div className="two-col">
                <label className="field">
                  <span>Cheapest plan</span>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={rich.price}
                    onChange={(e) => set("price", Math.max(0, Number(e.target.value) || 0))}
                  />
                </label>
                <label className="field">
                  <span>Currency</span>
                  <input value={rich.currency} maxLength={3} onChange={(e) => set("currency", e.target.value.toUpperCase())} />
                </label>
              </div>
              <p className="muted small">Use 0 when there's a free plan.</p>
              <div className="two-col">
                <label className="field">
                  <span>Category</span>
                  <select value={rich.category} onChange={(e) => set("category", e.target.value as RichResultsSettings["category"])}>
                    {Object.entries(CATEGORY_NAMES).map(([id, name]) => (
                      <option key={id} value={id}>{name}</option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>Runs on</span>
                  <input value={rich.os} maxLength={60} placeholder="Web" onChange={(e) => set("os", e.target.value)} />
                </label>
              </div>
            </>
          )}
          <div className="rich-summary">
            {all === null ? (
              <span className="muted small">Counting ratings…</span>
            ) : summary.average === null ? (
              <span className="small">No star ratings yet. Google gets nothing until someone rates you through your form.</span>
            ) : (
              <span className="small">
                Google gets <strong>{summary.average.toFixed(1)} stars</strong> from <strong>{summary.rated}</strong> rating{summary.rated === 1 ? "" : "s"}, and your wall
                page shows the same.
              </span>
            )}
            <span className="muted small">
              It counts every star rating left through your forms, including private feedback and testimonials you haven't approved, so the
              number stays honest. Imported testimonials don't count: Google doesn't allow ratings gathered from other sites.
            </span>
          </div>
          {isPublic && saved && (
            <a className="small" href={`https://search.google.com/test/rich-results?url=${encodeURIComponent(wallUrl)}`} target="_blank" rel="noreferrer">
              Check your wall page with Google's Rich Results Test<External />
            </a>
          )}
        </>
      )}

      {error && <div className="alert">{error}</div>}
      <button className="btn wide" onClick={save} disabled={saved}>{saved ? "Saved" : "Save"}</button>
    </section>
  );
}
