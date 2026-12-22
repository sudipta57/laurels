import { Component, lazy, type ComponentType, type ReactNode } from "react";

const RELOADED = "laurels:reloaded-for-update";

/**
 * A part of the dashboard that downloads the first time it's opened, so the first visit is quicker.
 * After an update the old files are gone; reload once to get the new ones instead of showing an error.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyPage<P extends Record<string, any>>(load: () => Promise<ComponentType<P>>) {
  return lazy(() =>
    load().then(
      (Component) => ({ default: Component }),
      (error: unknown) => {
        // At most one reload every 10 seconds, so a file that's really missing can't loop.
        const last = Number(sessionStorage.getItem(RELOADED) || 0);
        if (Date.now() - last > 10_000) {
          sessionStorage.setItem(RELOADED, String(Date.now()));
          window.location.reload();
          return new Promise<never>(() => {});
        }
        throw error;
      },
    ),
  );
}

/** Shown instead of a blank screen when a part of the dashboard couldn't be downloaded or crashed. */
export class LoadError extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="card empty stack" role="alert">
        <p>Something went wrong showing this page. Check your connection, then reload.</p>
        <div><button className="btn" onClick={() => window.location.reload()}>Reload</button></div>
      </div>
    );
  }
}
