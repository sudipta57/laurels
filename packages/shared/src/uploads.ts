export type UploadKind = "photo" | "video";

export const UPLOAD_LIMITS: Record<UploadKind, { maxBytes: number; types: Record<string, string> }> = {
  // Photos are resized in the browser to 256px, so they're tiny; the cap is generous.
  photo: { maxBytes: 2 * 1024 * 1024, types: { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } },
  // 90 seconds at ~1.5 Mbps is about 17 MB.
  video: { maxBytes: 30 * 1024 * 1024, types: { "video/mp4": "mp4", "video/webm": "webm" } },
};

export const MAX_VIDEO_SECONDS = 90;

/** Storage keys look like `<projectId>/<kind>/<uuid>.<ext>`. */
export function uploadKeyPattern(projectId: string, kind: UploadKind): RegExp {
  const exts = Object.values(UPLOAD_LIMITS[kind].types).join("|");
  const id = projectId.replace(/[^A-Za-z0-9-]/g, "");
  return new RegExp(`^${id}/${kind}/[0-9a-f-]{36}\\.(?:${exts})$`);
}

/** https anywhere, or http only on this machine (local development). */
export function isSafeMediaUrl(raw: string | null | undefined): boolean {
  if (!raw) return false;
  try {
    const u = new URL(raw);
    return u.protocol === "https:" || (u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1"));
  } catch {
    return false;
  }
}

/** A directly playable video file (our own uploads, or an imported .mp4/.webm link). */
export function isVideoFileUrl(raw: string | null | undefined): boolean {
  if (!raw || !isSafeMediaUrl(raw)) return false;
  return /\.(mp4|webm)$/i.test(new URL(raw).pathname);
}
