import { useCallback, useEffect, useState } from "react";
import type { SetupProgress, SetupStep } from "@laurels/shared";
import { api, navigate, SAVED_EVENT, type ProjectRole } from "./lib.ts";
import { ChevronDown } from "lucide-react";
import { Reveal, usePresence, useSmooth } from "./motion.tsx";

type Guide = SetupProgress & { role: ProjectRole };

const STEPS: Record<SetupStep, { title: string; text: string; action: string; tab: string; manual?: string }> = {
  form: {
    title: "Make the form yours",
    text: "Check the questions and the thank-you message, then save.",
    action: "Edit the form",
    tab: "share",
    manual: "It's fine as it is",
  },
  collect: {
    title: "Get your first testimonial",
    text: "Send your collection link to a happy customer, ask by email, or import ones you already have.",
    action: "Get your link",
    tab: "share",
  },
  approve: {
    title: "Approve it",
    text: "Approved testimonials show on your wall and widgets.",
    action: "Review new",
    tab: "inbox",
  },
  site: {
    title: "Put your wall on your site",
    text: "Add a widget or the wall to your website. This ticks itself once it's seen there.",
    action: "Get the code",
    tab: "wall",
    manual: "I've done this",
  },
};

/** A ring that fills as steps are done. */
function Ring({ done, total, size = 32 }: { done: number; total: number; size?: number }) {
  const c = 2 * Math.PI * 14;
  return (
    <svg className="guide-ring" width={size} height={size} viewBox="0 0 36 36" aria-hidden="true">
      <circle cx="18" cy="18" r="14" fill="none" stroke="var(--sand)" strokeWidth="4.5" />
      {done > 0 && (
        <circle
          cx="18" cy="18" r="14" fill="none" stroke="var(--ok)" strokeWidth="4.5" strokeLinecap="round"
          strokeDasharray={`${(done / total) * c} ${c}`} transform="rotate(-90 18 18)"
        />
      )}
    </svg>
  );
}

/**
 * The "Get started" guide in the side menu: four steps for a new project that tick
 * themselves off. Shown on every tab to people who can make changes, until it's hidden.
 * `compact` (phones): a small "2 of 4" button in the top bar that opens the guide over the page.
 */
export function SetupGuide({ projectId, path, compact = false }: { projectId: string; path: string; compact?: boolean }) {
  const [guide, setGuide] = useState<Guide | null>(null);
  const [open, setOpen] = useState(false);
  /** The step whose details are showing; the next one to do unless another was picked. */
  const [picked, setPicked] = useState<SetupStep | null>(null);
  const [confirmHide, setConfirmHide] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api<Guide>(`/projects/${projectId}/setup`).then(setGuide).catch(() => setGuide(null));
  }, [projectId]);

  // Check again on every tab change, after anything is saved, and when they come back to the page.
  useEffect(load, [load, path]);
  // On a phone the open guide covers the page, so going to another page closes it.
  useEffect(() => {
    if (compact) setOpen(false);
  }, [compact, path]);
  useEffect(() => {
    const again = () => document.visibilityState === "visible" && load();
    window.addEventListener(SAVED_EVENT, load);
    document.addEventListener("visibilitychange", again);
    return () => {
      window.removeEventListener(SAVED_EVENT, load);
      document.removeEventListener("visibilitychange", again);
    };
  }, [load]);

  const [smooth] = useSmooth();
  const pop = usePresence(open);
  if (!guide || guide.hidden || guide.role === "viewer") return null;

  async function save(setup: { hidden?: boolean; done?: string[] }) {
    setError(null);
    try {
      await api(`/projects/${projectId}`, { method: "PATCH", body: { settings: { setup } } });
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const total = guide.steps.length;
  const ticked = (id: SetupStep) => guide.steps.find((s) => s.id === id)?.done ?? false;
  const manualDone = guide.steps.filter((s) => s.done && STEPS[s.id].manual).map((s) => s.id);

  const popClass = compact ? " guide-pop" : "";
  let body;
  if (guide.next === null) {
    body = (
      <section className={`guide guide-done${popClass}`} aria-label="Get started" ref={smooth}>
        <div className="guide-head">
          <Ring done={total} total={total} />
          <span>
            <strong>All set</strong>
            <span className="muted small">This project is ready to collect and show testimonials.</span>
          </span>
        </div>
        <button className="btn secondary small" onClick={() => save({ hidden: true })}>Close</button>
        {error && <p className="guide-error small">{error}</p>}
      </section>
    );
  } else {
  const shown = picked && !ticked(picked) ? picked : guide.next;

  body = (
    <section className={`guide${open || compact ? " open" : ""}${popClass}`} aria-label="Get started" ref={smooth}>
      <button className="guide-head" aria-expanded={compact ? undefined : open} onClick={() => setOpen(!open)} disabled={compact}>
        <Ring done={guide.doneCount} total={total} />
        <span>
          <strong>Get started</strong>
          <span className="muted small">{guide.doneCount} of {total} done</span>
        </span>
        <ChevronDown className="guide-chevron" size={16} strokeWidth={2} aria-hidden="true" />
      </button>
      {!open && !compact && (
        <p className="guide-next small">
          Next: <strong>{STEPS[guide.next].title}</strong>
        </p>
      )}
      {(open || compact) && (
        <>
          <ol className="guide-steps">
            {guide.steps.map(({ id, done }) => {
              const step = STEPS[id];
              const showing = !done && id === shown;
              return (
                <li key={id} className={`${done ? "done" : ""}${showing ? " showing" : ""}`}>
                  <button className="guide-step" aria-expanded={done ? undefined : showing} disabled={done} onClick={() => setPicked(id)}>
                    <span className={`guide-check${done ? " on" : showing ? " now" : ""}`} aria-hidden="true" />
                    <span className="guide-title">
                      {step.title}
                      {done && <span className="sr-only"> (done)</span>}
                    </span>
                  </button>
                  <Reveal show={showing}>
                    <div className="guide-detail">
                      <p className="muted small">{step.text}</p>
                      <button className="btn small" onClick={() => navigate(`/app/p/${projectId}/${step.tab}`)}>{step.action}</button>
                      {step.manual && (
                        <button className="link small" onClick={() => save({ done: [...manualDone, id] })}>{step.manual}</button>
                      )}
                    </div>
                  </Reveal>
                </li>
              );
            })}
          </ol>
          {confirmHide ? (
            <p className="guide-hide small">
              Hide it for everyone on this project?{" "}
              <button className="link" onClick={() => save({ hidden: true })}>Hide</button>{" · "}
              <button className="link" onClick={() => setConfirmHide(false)}>Keep</button>
            </p>
          ) : (
            <button className="link small guide-hide" onClick={() => setConfirmHide(true)}>Hide this guide</button>
          )}
        </>
      )}
      {error && <p className="guide-error small">{error}</p>}
    </section>
  );
  }

  if (!compact) return body;
  const allDone = guide.next === null;
  return (
    <div className="guide-compact">
      <button
        className="guide-pill"
        aria-expanded={open}
        aria-label={allDone ? "Get started: all set" : `Get started: ${guide.doneCount} of ${total} done`}
        onClick={() => setOpen(!open)}
      >
        <Ring done={allDone ? total : guide.doneCount} total={total} size={22} />
        <span aria-hidden="true">{allDone ? "All set" : `${guide.doneCount} of ${total}`}</span>
      </button>
      {pop.mounted && (
        <>
          <button className={`guide-backdrop${pop.leaving ? " leaving" : ""}`} aria-label="Close the guide" tabIndex={-1} onClick={() => setOpen(false)} />
          <div className={`guide-pop-wrap${pop.leaving ? " leaving" : ""}`} inert={pop.leaving || undefined} onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>{body}</div>
        </>
      )}
    </div>
  );
}
