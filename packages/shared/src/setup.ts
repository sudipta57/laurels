import { z } from "zod";

/**
 * The "Get started" guide on a new project: four steps that tick themselves off.
 * form: the collection form has been looked over and saved (or changed).
 * collect: the first testimonial is in (from a form, an email request or an import).
 * approve: one is approved, so the wall shows something.
 * site: the wall or a widget has been seen on another site.
 */
export const SETUP_STEPS = ["form", "collect", "approve", "site"] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];

/** Steps people can tick by hand, because Laurels can't always see them happen. */
export const MANUAL_SETUP_STEPS = ["form", "site"] as const;

/** Kept in the project's settings, so the whole team sees the same guide. */
export const setupSettingsSchema = z.object({
  /** Hidden by someone on the team, or closed after everything was done. */
  hidden: z.boolean().default(false),
  /** Steps ticked by hand, or by saving the form. */
  done: z
    .array(z.enum(MANUAL_SETUP_STEPS))
    .max(10)
    .default([])
    .transform((d) => [...new Set(d)]),
});
export type SetupSettings = z.infer<typeof setupSettingsSchema>;

/** What the server knows about a project, for the guide. */
export interface SetupFacts {
  /** The main form differs from the one every project starts with, or there's a second form. */
  formChanged: boolean;
  /** Testimonials (not private feedback), whatever their status. */
  testimonials: number;
  approved: number;
  /** Times the wall or a widget loaded on another site, ever. */
  embedViews: number;
}

export interface SetupProgress {
  steps: { id: SetupStep; done: boolean }[];
  doneCount: number;
  /** The first step not done yet, or null when all are. */
  next: SetupStep | null;
  hidden: boolean;
}

export function setupProgress(facts: SetupFacts, setup: SetupSettings): SetupProgress {
  const ticked = new Set<string>(setup.done);
  const done: Record<SetupStep, boolean> = {
    form: facts.formChanged || ticked.has("form"),
    collect: facts.testimonials > 0,
    approve: facts.approved > 0,
    site: facts.embedViews > 0 || ticked.has("site"),
  };
  const steps = SETUP_STEPS.map((id) => ({ id, done: done[id] }));
  return {
    steps,
    doneCount: steps.filter((s) => s.done).length,
    next: steps.find((s) => !s.done)?.id ?? null,
    hidden: setup.hidden,
  };
}
