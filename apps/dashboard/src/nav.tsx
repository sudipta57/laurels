import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { ChartColumn, CircleUserRound, Ellipsis, Folder, Inbox, LayoutDashboard, Mail, Plug, Settings, Share2, ShieldCheck, Users, type LucideIcon } from "lucide-react";
import { authClient, navigate } from "./lib.ts";
import { usePresence } from "./motion.tsx";

// The menu: a side menu on wide screens; on phones a top bar, tabs along the bottom and a "More" sheet.

export type Tab = "inbox" | "numbers" | "wall" | "share" | "sales" | "team" | "connections" | "settings";

export const TABS: { key: Tab; label: string; icon: LucideIcon }[] = [
  { key: "inbox", label: "Inbox", icon: Inbox },
  { key: "numbers", label: "Numbers", icon: ChartColumn },
  { key: "wall", label: "Wall & widgets", icon: LayoutDashboard },
  { key: "share", label: "Collect & share", icon: Share2 },
  { key: "sales", label: "Sale emails", icon: Mail },
  { key: "team", label: "Team", icon: Users },
  { key: "connections", label: "Connections", icon: Plug },
  { key: "settings", label: "Settings", icon: Settings },
];

/** A menu icon: Lucide, sized and weighted for the menus. */
export function Icon({ of: Of }: { of: LucideIcon }) {
  return <Of size={18} strokeWidth={1.8} aria-hidden="true" />;
}

export function SideLink({ href, active, icon, children }: { href: string; active: boolean; icon: LucideIcon; children: ReactNode }) {
  return (
    <a
      className={`side-link${active ? " active" : ""}`}
      href={href}
      aria-current={active ? "page" : undefined}
      onClick={(e) => (e.preventDefault(), navigate(href))}
    >
      <Icon of={icon} />
      {children}
    </a>
  );
}

export const PROJECTS_ICON = Folder;
export const ACCOUNT_ICON = CircleUserRound;
export const ADMIN_ICON = ShieldCheck;

/** The four pages people use most, along the bottom; the rest are under More. Short names fit five across. */
const BOTTOM: { key: Tab; short: string }[] = [
  { key: "inbox", short: "Inbox" },
  { key: "wall", short: "Wall" },
  { key: "share", short: "Collect" },
  { key: "numbers", short: "Numbers" },
];
const UNDER_MORE: Tab[] = ["sales", "team", "connections", "settings"];
const tabInfo = (key: Tab) => TABS.find((t) => t.key === key)!;

/** Tabs fixed to the bottom of a phone screen, inside a project. */
export function TabBar({ projectId, tab, email }: { projectId: string; tab: Tab; email: string }) {
  const [more, setMore] = useState(false);
  const moreButton = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLDivElement>(null);

  // A page picked anywhere closes the sheet.
  useEffect(() => setMore(false), [tab, projectId]);
  useEffect(() => {
    if (more) sheet.current?.querySelector<HTMLElement>("a, button")?.focus();
  }, [more]);

  const close = () => {
    setMore(false);
    moreButton.current?.focus();
  };
  const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
  const moreActive = more || UNDER_MORE.includes(tab);
  const sheetShown = usePresence(more);
  const leaving = sheetShown.leaving ? " leaving" : "";

  return (
    <>
      {sheetShown.mounted && (
        <>
          <button className={`more-backdrop${leaving}`} aria-label="Close" tabIndex={-1} onClick={close} />
          <div className={`more-sheet${leaving}`} id="more-sheet" role="dialog" aria-label="More" ref={sheet} onKeyDown={onKey} inert={sheetShown.leaving || undefined}>
            <span className="more-grab" aria-hidden="true" />
            <nav className="more-grid" aria-label="More pages">
              {UNDER_MORE.map((key) => {
                const t = tabInfo(key);
                return (
                  <SideLink key={key} href={`/app/p/${projectId}/${key}`} active={tab === key} icon={t.icon}>
                    {t.label}
                  </SideLink>
                );
              })}
            </nav>
            <div className="more-rest">
              <SideLink href="/app/" active={false} icon={PROJECTS_ICON}>All projects</SideLink>
              <SideLink href="/app/settings" active={false} icon={ACCOUNT_ICON}>Account</SideLink>
              <div className="more-who">
                <span className="who" title={email}>{email}</span>
                <button className="btn ghost small" onClick={() => authClient.signOut()}>Sign out</button>
              </div>
            </div>
          </div>
        </>
      )}
      <nav className="tabbar" aria-label="This project">
        {BOTTOM.map(({ key, short }) => {
          const href = `/app/p/${projectId}/${key}`;
          const active = tab === key && !more;
          return (
            <a
              key={key}
              href={href}
              className={active ? "active" : undefined}
              aria-current={tab === key ? "page" : undefined}
              aria-label={tabInfo(key).label}
              onClick={(e) => (e.preventDefault(), navigate(href))}
            >
              <Icon of={tabInfo(key).icon} />
              <span aria-hidden="true">{short}</span>
            </a>
          );
        })}
        <button
          ref={moreButton}
          className={moreActive ? "active" : undefined}
          aria-expanded={more}
          aria-controls="more-sheet"
          onClick={() => (more ? close() : setMore(true))}
        >
          <Icon of={Ellipsis} />
          <span>More</span>
        </button>
      </nav>
    </>
  );
}
