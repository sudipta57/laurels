import { finishConnecting, setPending } from "./storage.ts";

const POST_PATTERNS = ["https://x.com/*/status/*", "https://twitter.com/*/status/*", "https://mobile.twitter.com/*/status/*"];

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: "selection", title: "Save “%s” to Laurels", contexts: ["selection"] });
    chrome.contextMenus.create({ id: "post-link", title: "Save this post to Laurels", contexts: ["link"], targetUrlPatterns: POST_PATTERNS });
    chrome.contextMenus.create({ id: "post-page", title: "Save this post to Laurels", contexts: ["page"], documentUrlPatterns: POST_PATTERNS });
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const url = info.menuItemId === "post-link" ? info.linkUrl : (info.pageUrl ?? tab?.url);
  if (!url) return;
  await setPending({
    text: info.menuItemId === "selection" ? (info.selectionText ?? "").trim() : "",
    url,
    title: info.menuItemId === "post-link" ? undefined : tab?.title,
  });
  await chrome.windows.create({ url: chrome.runtime.getURL("save.html"), type: "popup", width: 440, height: 620 });
});

// The popup closes while Chrome asks for access, so the connection is finished here.
chrome.permissions.onAdded.addListener(() => {
  void finishConnecting();
});
