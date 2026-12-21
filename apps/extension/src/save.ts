import { guessAuthor, isPostUrl } from "./page.ts";
import { api, ApiError, getPending, getSettings, saveSettings } from "./storage.ts";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

interface Project {
  id: string;
  name: string;
}

function message(text: string, ok = false) {
  const el = $("message");
  el.textContent = text;
  el.className = ok ? "notice" : "alert";
  el.hidden = !text;
}

/** Hidden fields must also be disabled, or their "required" rule blocks the form. */
function setManual(on: boolean) {
  const fields = $<HTMLFieldSetElement>("manual");
  fields.hidden = !on;
  fields.disabled = !on;
}

async function init() {
  const [s, pending] = await Promise.all([getSettings(), getPending()]);
  if (!pending) {
    message("Nothing to save. Select text on a page, right-click it and choose “Save to Laurels”.");
    $("form").hidden = true;
    return;
  }
  if (!s.baseUrl || !s.apiKey) {
    message("Connect the extension first: click the Laurels icon in your toolbar.");
    $("form").hidden = true;
    return;
  }

  const autoPost = isPostUrl(pending.url) && !pending.text;
  $<HTMLTextAreaElement>("text").value = pending.text;
  $<HTMLInputElement>("authorName").value = guessAuthor(pending.title);
  $("source").textContent = pending.url;
  $("autoNote").hidden = !autoPost;
  setManual(!autoPost);

  try {
    const projects = await api<Project[]>({ baseUrl: s.baseUrl, apiKey: s.apiKey }, "/projects");
    const select = $<HTMLSelectElement>("project");
    select.replaceChildren(...projects.map((p) => new Option(p.name, p.id, false, p.id === s.projectId)));
    if (!projects.length) message("Create a project in your Laurels dashboard first.");
  } catch (err) {
    message((err as Error).message);
  }

  $("form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const projectId = $<HTMLSelectElement>("project").value;
    const manual = !$("manual").hidden;
    const button = $<HTMLButtonElement>("save");
    button.disabled = true;
    message("");
    try {
      await api({ baseUrl: s.baseUrl!, apiKey: s.apiKey! }, `/projects/${projectId}/import/link`, {
        url: pending.url,
        via: "extension",
        status: $<HTMLInputElement>("approve").checked ? "approved" : "pending",
        ...(manual
          ? {
              text: $<HTMLTextAreaElement>("text").value,
              authorName: $<HTMLInputElement>("authorName").value,
              authorRole: $<HTMLInputElement>("authorRole").value,
            }
          : {}),
      });
      await saveSettings({ projectId });
      await chrome.storage.session.remove("pending");
      message("Saved to Laurels ✓", true);
      $("form").hidden = true;
      setTimeout(() => window.close(), 1200);
    } catch (err) {
      if (err instanceof ApiError && err.needsText) {
        setManual(true);
        $("autoNote").hidden = true;
      }
      message((err as Error).message);
      button.disabled = false;
    }
  });
}

init();
