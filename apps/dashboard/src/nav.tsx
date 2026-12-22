import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { authClient, navigate } from "./lib.ts";

// The menu: a side menu on wide screens; on phones a top bar, tabs along the bottom and a "More" sheet.

export type Tab = "inbox" | "numbers" | "wall" | "share" | "sales" | "team" | "connections" | "settings";

export const TABS: { key: Tab; label: string; icon: ReactNode }[] = [
  { key: "inbox", label: "Inbox", icon: <path d="M3 13h4l2 3h6l2-3h4M5 5h14l2 8v6H3v-6z" /> },
  { key: "numbers", label: "Numbers", icon: <path d="M5 20V11M12 20V5M19 20v-6M3 20h18" /> },
  { key: "wall", label: "Wall & widgets", icon: <path d="M4 4h7v9H4zM13 4h7v5h-7zM13 11h7v9h-7zM4 15h7v5H4z" /> },
  { key: "share", label: "Collect & share", icon: <path d="M15 8a3 3 0 1 0-3-3M9 15a3 3 0 1 0 3 3M18 16a3 3 0 1 0 0-6M6 12a3 3 0 1 0 0 6M8.6 13.5l6.8 3M15.4 7.5l-6.8 3" /> },
  { key: "sales", label: "Sale emails", icon: <path d="M3 6h18v12H3zM3 7l9 6 9-6" /> },
  { key: "team", label: "Team", icon: <path d="M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 6.5M18.5 14.5A6.5 6.5 0 0 1 21.5 20" /> },
  { key: "connections", label: "Connections", icon: <path d="M9 3v4M15 3v4M7 7h10v3a5 5 0 0 1-10 0zM12 15v6" /> },
  { key: "settings", label: "Settings", icon: <path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /> },
];

export function Icon({ children }: { children: ReactNode }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

export function SideLink({ href, active, icon, children }: { href: string; active: boolean; icon: ReactNode; children: ReactNode }) {
  return (
    <a
      className={`side-link${active ? " active" : ""}`}
      href={href}
      aria-current={active ? "page" : undefined}
      onClick={(e) => (e.preventDefault(), navigate(href))}
    >
      <Icon>{icon}</Icon>
      {children}
    </a>
  );
}

const PROJECTS_ICON = <path d="M3 7h7l2 2h9v10H3z" />;
const ACCOUNT_ICON = <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0" />;
export { PROJECTS_ICON, ACCOUNT_ICON };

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

  return (
    <>
      {more && (
        <>
          <button className="more-backdrop" aria-label="Close" tabIndex={-1} onClick={close} />
          <div className="more-sheet" id="more-sheet" role="dialog" aria-label="More" ref={sheet} onKeyDown={onKey}>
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
              <Icon>{tabInfo(key).icon}</Icon>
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
          <Icon>
            <path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth="3" />
          </Icon>
          <span>More</span>
        </button>
      </nav>
    </>
  );
}
