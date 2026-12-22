import { useEffect, useState } from "react";
import { LineChart } from "./LineChart.tsx";
import { api, type Project } from "./lib.ts";
import { useSmooth } from "./motion.tsx";

/** What GET /api/projects/:id/stats returns. */
interface Stats {
  days: string[];
  totals: { formViews: number; responses: number; responseRate: number | null; wallViews: number; embedViews: number };
  series: { formViews: number[]; responses: number[]; views: number[] };
  forms: { id: string; name: string; views: number; responses: number; responseRate: number | null }[];
  walls: { id: string; name: string; pageViews: number; embedViews: number }[];
}

/** Chart colours, checked for colour blindness and contrast against the card: a lighter step of the brand navy, and coral. */
const VISITS = "#34559C";
const RESPONSES = "#FF6845";

const RANGES = [7, 30, 90] as const;
const pct = (r: number | null) => (r === null ? "–" : `${r.toLocaleString(undefined, { maximumFractionDigits: 1 })}%`);
const num = (n: number) => n.toLocaleString();

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="tile">
      <span className="tile-label">{label}</span>
      <span className="tile-value">{value}</span>
      {hint && <span className="tile-hint">{hint}</span>}
    </div>
  );
}

/** Form visits and response rate, and views of the wall and each widget. */
export function NumbersTab({ project }: { project: Project }) {
  const [smooth] = useSmooth();
  const [days, setDays] = useState<(typeof RANGES)[number]>(30);
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    api<Stats>(`/projects/${project.id}/stats?days=${days}`)
      .then((s) => (setStats(s), setError(null)))
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, [project.id, days]);

  const t = stats?.totals;
  const anyVisits = !!stats && stats.series.formViews.some((v) => v > 0);
  const anyViews = !!stats && stats.series.views.some((v) => v > 0);

  return (
    <div ref={smooth} className="stack numbers">
      <div className="filters" role="group" aria-label="Time range">
        <div className="segmented">
          {RANGES.map((r) => (
            <button key={r} className={days === r ? "active" : ""} aria-pressed={days === r} onClick={() => setDays(r)}>
              Last {r} days
            </button>
          ))}
        </div>
      </div>
      {error && <div className="alert">{error}</div>}
      {!stats ? (
        <p className="muted">Loading…</p>
      ) : (
        // While a new range loads, the old numbers stay, dimmed.
        <div className="stack" style={{ opacity: loading ? 0.5 : 1, transition: "opacity .15s" }}>
          <div className="tiles">
            <Tile label="Form visits" value={num(t!.formViews)} />
            <Tile label="Responses" value={num(t!.responses)} hint="Testimonials and private feedback" />
            <Tile label="Response rate" value={pct(t!.responseRate)} hint="Responses for every form visit" />
            <Tile label="Wall page views" value={num(t!.wallViews)} />
            <Tile label="Widget views" value={num(t!.embedViews)} hint="The wall and widgets on other sites" />
          </div>

          <section className="card stack">
            <h2>Form visits and responses</h2>
            {anyVisits ? (
              <LineChart
                partialLast
                label={`Form visits and responses per day, last ${days} days`}
                days={stats.days}
                series={[
                  { name: "Form visits", color: VISITS, values: stats.series.formViews },
                  { name: "Responses", color: RESPONSES, values: stats.series.responses },
                ]}
              />
            ) : (
              <p className="muted small">No form visits in these days yet. Share your collection link from Collect & share.</p>
            )}
            <table className="table numbers-table">
              <thead>
                <tr>
                  <th>Form</th>
                  <th>Visits</th>
                  <th>Responses</th>
                  <th>Response rate</th>
                </tr>
              </thead>
              <tbody>
                {stats.forms.map((f) => (
                  <tr key={f.id}>
                    <td>{f.name}</td>
                    <td>{num(f.views)}</td>
                    <td>{num(f.responses)}</td>
                    <td>{pct(f.responseRate)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="card stack">
            <h2>Wall and widget views</h2>
            {anyViews ? (
              <LineChart partialLast label={`Wall and widget views per day, last ${days} days`} days={stats.days} series={[{ name: "Views", color: VISITS, values: stats.series.views }]} />
            ) : (
              <p className="muted small">No views in these days yet. Add your wall or a widget to your site from Wall & widgets.</p>
            )}
            <table className="table numbers-table">
              <thead>
                <tr>
                  <th>Wall or widget</th>
                  <th>Wall page</th>
                  <th>On other sites</th>
                </tr>
              </thead>
              <tbody>
                {stats.walls.map((w) => (
                  <tr key={w.id}>
                    <td>{w.name}</td>
                    <td>{w.id === "wall" ? num(w.pageViews) : "–"}</td>
                    <td>{num(w.embedViews)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <p className="muted small">
            Counted without cookies and without storing anything about visitors: just a number per day. Bots and link previews don't count, and
            a widget reloaded within a minute may count once. Days are in UTC.
          </p>
        </div>
      )}
    </div>
  );
}
