import { normaliseBaseUrl } from "./page.ts";
import { api, clearSettings, finishConnecting, getSettings, saveSettings, setConnecting, takeConnectError, type ConnectResult } from "./storage.ts";

/** The hosted version, until someone enters their own server's address. */
const DEFAULT_URL = "https://laurels.codewithsudipta.com";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

interface Project {
  id: string;
  name: string;
}

function show(state: "connect" | "connected") {
  $("connect").hidden = state !== "connect";
  $("connected").hidden = state !== "connected";
}

function message(text: string, ok = false) {
  const el = $("message");
  el.textContent = text;
  el.className = ok ? "notice" : "alert";
  el.hidden = !text;
}

async function loadProjects(baseUrl: string, apiKey: string, selected?: string) {
  const projects = await api<Project[]>({ baseUrl, apiKey }, "/projects");
  const select = $<HTMLSelectElement>("project");
  select.replaceChildren(...projects.map((p) => new Option(p.name, p.id, false, p.id === selected)));
  if (!projects.length) message("Create a project in your Laurels dashboard first.");
  return projects;
}

async function init() {
  const s = await getSettings();
  $<HTMLInputElement>("baseUrl").value = s.baseUrl ?? DEFAULT_URL;
  if (s.baseUrl && s.apiKey) {
    show("connected");
    $("who").textContent = `${s.email ?? "Connected"} · ${new URL(s.baseUrl).host}`;
    try {
      const projects = await loadProjects(s.baseUrl, s.apiKey, s.projectId);
      if (!s.projectId && projects[0]) await saveSettings({ projectId: projects[0].id });
    } catch (err) {
      message((err as Error).message);
    }
  } else {
    show("connect");
  }
  $<HTMLAnchorElement>("keysLink").href = `${normaliseBaseUrl($<HTMLInputElement>("baseUrl").value) ?? DEFAULT_URL}/app/settings`;
}

$("connectForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  message("");
  const baseUrl = normaliseBaseUrl($<HTMLInputElement>("baseUrl").value);
  const apiKey = $<HTMLInputElement>("apiKey").value.trim();
  if (!baseUrl) return message("Enter your Laurels address, starting with https://");
  if (!apiKey.startsWith("lw_")) return message("Paste an API key from Account → API keys. It starts with lw_");

  // Ask for access to this one Laurels server only. Chrome may close this popup while it asks,
  // so the address and key are kept first and the background finishes once access is granted.
  await setConnecting({ baseUrl, apiKey });
  const granted = await chrome.permissions.request({ origins: [`${baseUrl}/*`] });
  if (!granted) {
    await chrome.storage.session.remove("connecting");
    return message("The extension needs access to your Laurels address to save testimonials.");
  }
  await showResult(await finishConnecting());
});

async function showResult(r: ConnectResult) {
  if (r.status === "none") return;
  const error = await takeConnectError();
  await init();
  if (r.status === "connected") return message("Connected. Select text on any page, right-click, and choose “Save to Laurels”.", true);
  if (error?.baseUrl) $<HTMLInputElement>("baseUrl").value = error.baseUrl;
  message(r.message);
}

$("project").addEventListener("change", (e) => saveSettings({ projectId: (e.target as HTMLSelectElement).value }));

$("disconnect").addEventListener("click", async () => {
  const s = await getSettings();
  await clearSettings();
  if (s.baseUrl) await chrome.permissions.remove({ origins: [`${s.baseUrl}/*`] }).catch(() => false);
  message("");
  await init();
});

$<HTMLInputElement>("baseUrl").addEventListener("input", (e) => {
  const base = normaliseBaseUrl((e.target as HTMLInputElement).value);
  if (base) $<HTMLAnchorElement>("keysLink").href = `${base}/app/settings`;
});

// The background may already have finished a connection while the popup was closed.
finishConnecting().then(async (r) => {
  if (r.status !== "none") return showResult(r);
  await init();
  const error = await takeConnectError();
  if (error) {
    // Show the address that was tried, so a typo is easy to spot.
    if (error.baseUrl) $<HTMLInputElement>("baseUrl").value = error.baseUrl;
    message(error.message);
  }
});
