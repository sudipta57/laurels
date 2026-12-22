import { getTransitionSizes, type AutoAnimationPlugin } from "@formkit/auto-animate";
import { useAutoAnimate } from "@formkit/auto-animate/react";
import { useCallback, useEffect, useRef, useState, type ReactNode, type RefCallback } from "react";

// Movement in the dashboard: things slide into place instead of jumping.
// People who ask their system for less motion get none (auto-animate and styles.css both check).

/** How long a movement takes, in milliseconds. styles.css uses the same (--motion). */
export const MOTION_MS = 220;

/** True for people who ask their system for less motion. */
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * How things move: what leaves fades quickly (so it barely overlaps what slides
 * into its place), what stays glides to its new place, and what's new fades in
 * once the room for it is mostly made.
 */
// auto-animate calls a plugin with (el, "remain", old place, new place), whatever its types call them.
const moves: AutoAnimationPlugin = (el, action, was, now) => {
  if (action === "remove") {
    return new KeyframeEffect(el, [{ opacity: 1, transform: "scale(1)" }, { opacity: 0, transform: "scale(0.98)" }], { duration: MOTION_MS * 0.6, easing: "ease-out" });
  }
  if (action === "add") {
    return new KeyframeEffect(
      el,
      [{ opacity: 0, transform: "scale(0.98)" }, { opacity: 0, transform: "scale(0.98)", offset: 0.35 }, { opacity: 1, transform: "scale(1)" }],
      { duration: MOTION_MS * 1.5, easing: "ease-out" },
    );
  }
  // "remain": slide from where it was. Only the smooth box itself grows or shrinks: squeezing
  // what's inside would wrap its words for a moment.
  const a = was!;
  const b = now!;
  const [, , heightFrom, heightTo] = getTransitionSizes(el, a, b);
  // Something whose bottom (or right) edge didn't move is anchored there: it only changes size.
  const dx = a.left + a.width === b.left + b.width ? 0 : a.left - b.left;
  const dy = a.top + a.height === b.top + b.height ? 0 : a.top - b.top;
  const start: Keyframe = { transform: `translate(${dx}px, ${dy}px)` };
  const end: Keyframe = { transform: "translate(0, 0)" };
  // A box that's smooth itself (and not paused, see useSmooth) grows and shrinks.
  if (heightFrom !== heightTo && el.getAttribute("data-smooth") === "on") {
    start.height = `${heightFrom}px`;
    end.height = `${heightTo}px`;
  }
  return new KeyframeEffect(el, [start, end], { duration: MOTION_MS, easing: "ease-out" });
};

/**
 * A ref for a list or a stack: whatever is added, removed or moved inside it
 * slides into place, and the box grows or shrinks smoothly, so what's below
 * follows instead of jumping. Only the element's own children animate.
 * The second value turns the animations off and on (for a whole new list, say).
 */
export function useSmooth<T extends HTMLElement = HTMLElement>(): [RefCallback<T>, (on: boolean) => void] {
  // auto-animate leaves out people who ask for less motion, but not with a plugin: check here.
  const [ref, enable] = useAutoAnimate<T>(calm() ? {} : moves);
  const box = useRef<T | null>(null);
  const mark = useCallback(
    (el: T | null) => {
      box.current = el;
      el?.setAttribute("data-smooth", "on");
      ref(el);
    },
    [ref],
  );
  const toggle = useCallback(
    (on: boolean) => {
      // A smooth box inside another one: the outer one mustn't animate it while it's paused either.
      box.current?.setAttribute("data-smooth", on ? "on" : "off");
      enable(on);
    },
    [enable],
  );
  return [mark, toggle];
}

/** Fades an element in, for content that was swapped all at once. */
export function fadeIn(el: Element | null) {
  if (!el || calm()) return;
  el.animate([{ opacity: 0, transform: "translateY(4px)" }, { opacity: 1, transform: "none" }], { duration: MOTION_MS, easing: "ease-out" });
}

/** Several refs on one element, for useSmooth plus a ref of your own. */
export function useRefs<T>(...refs: (RefCallback<T> | { current: T | null })[]): RefCallback<T> {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useCallback((el: T | null) => refs.forEach((r) => (typeof r === "function" ? r(el) : (r.current = el))), refs);
}

/**
 * Keeps something on screen for its closing animation after `show` turns false.
 * `leaving` is true while it closes: give it a class with an animation out.
 */
export function usePresence(show: boolean, ms = MOTION_MS): { mounted: boolean; leaving: boolean } {
  const [mounted, setMounted] = useState(show);
  useEffect(() => {
    if (show) {
      setMounted(true);
      return;
    }
    const t = setTimeout(() => setMounted(false), ms);
    return () => clearTimeout(t);
  }, [show, ms]);
  return { mounted: show || mounted, leaving: !show && mounted };
}

/** What was shown last, so something closing keeps its content while it animates out. */
export function useLast<T>(value: T, keep: boolean): T {
  const last = useRef(value);
  if (keep) last.current = value;
  return keep ? value : last.current;
}

/**
 * Content that opens and closes in place: it grows from nothing and shrinks
 * back, and what's below moves with it. Inside a flex or grid box, pass its
 * `gap` (in pixels), so the space before it grows and shrinks too.
 */
export function Reveal({ show, children, gap, className = "" }: { show: boolean; children: ReactNode; gap?: number; className?: string }) {
  const { mounted, leaving } = usePresence(show);
  const content = useLast(children, show);
  // Clipped only while it moves, so focus rings and shadows show once it's open.
  const [settled, setSettled] = useState(false);
  useEffect(() => setSettled(false), [show]);
  if (!mounted) return null;
  return (
    <div
      className={`reveal${leaving ? " leaving" : ""}${settled ? " settled" : ""} ${className}`}
      style={gap ? { marginTop: -gap } : undefined}
      inert={leaving || undefined}
      onAnimationEnd={(e) => e.target === e.currentTarget && show && setSettled(true)}
    >
      <div>{gap ? <div style={{ paddingTop: gap }}>{content}</div> : content}</div>
    </div>
  );
}

/**
 * Calls `refresh` when you come back to the page (another tab, another window),
 * and every `every` milliseconds while you're on it. It stops checking after
 * ten quiet minutes, and starts again as soon as you move the mouse or type.
 */
export function useLive(refresh: () => void, every?: number) {
  const latest = useRef(refresh);
  latest.current = refresh;
  useEffect(() => {
    let last = Date.now();
    let active = Date.now();
    const run = () => {
      // Coming back fires both focus and visibilitychange: check once.
      if (document.visibilityState !== "visible" || Date.now() - last < 2000) return;
      last = Date.now();
      latest.current();
    };
    const back = () => ((active = Date.now()), run());
    const touch = () => (active = Date.now());
    const timer = every ? window.setInterval(() => Date.now() - active < 10 * 60_000 && run(), every) : undefined;
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    window.addEventListener("pointermove", touch, { passive: true });
    window.addEventListener("keydown", touch);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("focus", back);
      window.removeEventListener("pointermove", touch);
      window.removeEventListener("keydown", touch);
    };
  }, [every]);
}
