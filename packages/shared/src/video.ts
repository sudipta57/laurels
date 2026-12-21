/**
 * Only YouTube and Loom links are accepted, and embeds are always rebuilt
 * from the extracted ID, so user input never becomes an iframe src directly.
 */
export type VideoRef = { provider: "youtube" | "loom"; id: string };

export function parseVideoUrl(raw: string | null | undefined): VideoRef | null {
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname.replace(/^www\.|^m\./, "");
  const idOk = (id: string | undefined | null) => (id && /^[A-Za-z0-9_-]{6,64}$/.test(id) ? id : null);

  if (host === "youtu.be") {
    const id = idOk(url.pathname.slice(1));
    return id ? { provider: "youtube", id } : null;
  }
  if (host === "youtube.com" || host === "youtube-nocookie.com") {
    const parts = url.pathname.split("/").filter(Boolean);
    const id =
      idOk(url.searchParams.get("v")) ??
      (["shorts", "embed", "live"].includes(parts[0] ?? "") ? idOk(parts[1]) : null);
    return id ? { provider: "youtube", id } : null;
  }
  if (host === "loom.com") {
    const parts = url.pathname.split("/").filter(Boolean);
    const id = ["share", "embed"].includes(parts[0] ?? "") ? idOk(parts[1]) : null;
    return id ? { provider: "loom", id } : null;
  }
  return null;
}

export function videoEmbedUrl(v: VideoRef): string {
  return v.provider === "youtube"
    ? `https://www.youtube-nocookie.com/embed/${v.id}`
    : `https://www.loom.com/embed/${v.id}`;
}
