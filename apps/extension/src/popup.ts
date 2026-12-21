import { normaliseBaseUrl } from "./page.ts";
import { api, ApiError, clearSettings, getSettings, saveSettings } from "./storage.ts";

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
  $<HTMLInputElement>("baseUrl").value = s.baseUrl ?? "https://laurels.dev";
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
  $<HTMLAnchorElement>("keysLink").href = `${normaliseBaseUrl($<HTMLInputElement>("baseUrl").value) ?? "https://laurels.dev"}/app/settings`;
}

$("connectForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  message("");
  const baseUrl = normaliseBaseUrl($<HTMLInputElement>("baseUrl").value);
  const apiKey = $<HTMLInputElement>("apiKey").value.trim();
  if (!baseUrl) return message("Enter your Laurels address, starting with https://");
  if (!apiKey.startsWith("lw_")) return message("Paste an API key from Account → API keys. It starts with lw_");

  // Ask for access to this one Laurels server only.
  const granted = await chrome.permissions.request({ origins: [`${baseUrl}/*`] });
  if (!granted) return message("The extension needs access to your Laurels address to save testimonials.");

  try {
    const me = await api<{ email: string }>({ baseUrl, apiKey }, "/me");
    await saveSettings({ baseUrl, apiKey, email: me.email });
    await init();
    message("Connected. Select text on any page, right-click, and choose “Save to Laurels”.", true);
  } catch (err) {
    message(err instanceof ApiError && err.status === 401 ? "That key didn't work. Create a new one and try again." : (err as Error).message);
  }
});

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

init();
