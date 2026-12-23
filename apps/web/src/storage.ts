import { AwsClient } from "aws4fetch";

export interface StorageConfig {
  endpoint: string;
  bucket: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** Where uploaded files are publicly readable, e.g. an R2 public bucket URL. */
  publicUrl: string;
}

export interface Storage {
  /** A short-lived URL the browser can PUT exactly one file of this type and size to. */
  presignPut(key: string, contentType: string, size: number, expiresInSeconds?: number): Promise<string>;
  /** Size and type of a stored file, or null if it isn't there. */
  head(key: string): Promise<{ size: number; contentType: string } | null>;
  /** Removes a stored file. A file that isn't there counts as removed. */
  delete(key: string): Promise<void>;
  publicUrl(key: string): string;
}

/** S3-compatible storage (Cloudflare R2, AWS S3, MinIO…) using path-style URLs. */
/**
 * Calls to a bucket never follow redirects: the endpoint is typed in by a project admin, and a
 * redirect could point the server at an address inside its own network.
 */
const noRedirects =
  (fetchImpl: typeof fetch): typeof fetch =>
  (input, init) =>
    fetchImpl(input, { ...init, redirect: "manual" });

export function createS3Storage(cfg: StorageConfig, rawFetch: typeof fetch = fetch): Storage {
  const fetchImpl = noRedirects(rawFetch);
  const client = new AwsClient({
    accessKeyId: cfg.accessKeyId,
    secretAccessKey: cfg.secretAccessKey,
    service: "s3",
    region: cfg.region,
  });
  const endpoint = cfg.endpoint.replace(/\/+$/, "");
  const objectUrl = (key: string) => `${endpoint}/${cfg.bucket}/${key.split("/").map(encodeURIComponent).join("/")}`;

  return {
    async presignPut(key, contentType, size, expiresInSeconds = 600) {
      const url = new URL(objectUrl(key));
      url.searchParams.set("X-Amz-Expires", String(expiresInSeconds));
      // Signing content-length and content-type means the upload must match exactly.
      const signed = await client.sign(url.toString(), {
        method: "PUT",
        headers: { "content-type": contentType, "content-length": String(size) },
        aws: { signQuery: true, allHeaders: true },
      });
      return signed.url;
    },
    async head(key) {
      const res = await fetchImpl(await client.sign(objectUrl(key), { method: "HEAD" }));
      if (!res.ok) return null;
      return {
        size: Number(res.headers.get("content-length") ?? "0"),
        contentType: (res.headers.get("content-type") ?? "").split(";")[0]!.trim(),
      };
    },
    async delete(key) {
      const res = await fetchImpl(await client.sign(objectUrl(key), { method: "DELETE" }));
      // S3 answers 204 whether or not the file existed; some services say 404 for a missing one.
      if (!res.ok && res.status !== 404) throw new Error(`Storage said ${res.status} when deleting ${key}`);
    },
    publicUrl(key) {
      return `${cfg.publicUrl.replace(/\/+$/, "")}/${key}`;
    },
  };
}

export interface StorageCheckStep {
  id: "write" | "publicRead" | "uploads";
  ok: boolean;
  message: string;
}

/** The error code in an S3 XML error body, e.g. "NoSuchBucket". */
async function s3Code(res: Response): Promise<string | null> {
  const body = await res.text().catch(() => "");
  return body.match(/<Code>([^<]+)<\/Code>/)?.[1] ?? null;
}

const CHECK_BODY = "laurels-check";

/**
 * Tries a bucket the way uploads will use it: Laurels writes a small file with the keys, reads it back from the
 * public address, and asks whether the collection form (at `origin`) may upload from the browser (CORS).
 * The test file is deleted afterwards.
 */
export async function checkStorage(cfg: StorageConfig, origin: string, rawFetch: typeof fetch = fetch): Promise<{ ok: boolean; steps: StorageCheckStep[] }> {
  const fetchImpl = noRedirects(rawFetch);
  const client = new AwsClient({ accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey, service: "s3", region: cfg.region });
  const key = `laurels-check/${crypto.randomUUID()}.txt`;
  const objectUrl = `${cfg.endpoint.replace(/\/+$/, "")}/${cfg.bucket}/${key}`;
  const steps: StorageCheckStep[] = [];
  const skipped = (id: StorageCheckStep["id"]) => steps.push({ id, ok: false, message: "Not checked yet: fix the step above first." });

  try {
    const res = await fetchImpl(await client.sign(objectUrl, { method: "PUT", headers: { "content-type": "text/plain" }, body: CHECK_BODY }));
    if (res.ok) {
      steps.push({ id: "write", ok: true, message: "Laurels can save files in this bucket." });
    } else {
      const code = await s3Code(res);
      const message =
        code === "NoSuchBucket" || res.status === 404
          ? `There's no bucket called "${cfg.bucket}" at this endpoint.`
          : code === "InvalidAccessKeyId" || code === "SignatureDoesNotMatch" || res.status === 401
            ? "The bucket didn't accept these keys. Check the access key ID and the secret."
            : res.status === 403
              ? "The keys work, but they can't write to this bucket. Give them read and write access to it."
              : `The bucket answered with an error (${code ?? res.status}).`;
      steps.push({ id: "write", ok: false, message });
    }
  } catch {
    steps.push({ id: "write", ok: false, message: "Couldn't reach the endpoint. Check the address." });
  }
  if (!steps[0]!.ok) {
    skipped("publicRead");
    skipped("uploads");
    return { ok: false, steps };
  }

  try {
    const res = await fetchImpl(`${cfg.publicUrl.replace(/\/+$/, "")}/${key}`);
    const ok = res.status === 200 && (await res.text()).trim() === CHECK_BODY;
    steps.push({
      id: "publicRead",
      ok,
      message: ok
        ? "Uploaded files can be seen at the public address."
        : "Files can't be seen at the public address. Turn on public access for the bucket (an r2.dev address or your own domain) and use that address.",
    });
  } catch {
    steps.push({ id: "publicRead", ok: false, message: "Couldn't reach the public address. Check it." });
  }

  try {
    const res = await fetchImpl(objectUrl, {
      method: "OPTIONS",
      headers: { Origin: origin, "Access-Control-Request-Method": "PUT", "Access-Control-Request-Headers": "content-type" },
    });
    const allowOrigin = res.headers.get("access-control-allow-origin");
    const methods = res.headers.get("access-control-allow-methods");
    const ok = res.ok && (allowOrigin === origin || allowOrigin === "*") && (!methods || /\bPUT\b/i.test(methods));
    steps.push({
      id: "uploads",
      ok,
      message: ok
        ? `The collection form can upload to it from ${origin}.`
        : `The bucket doesn't let the collection form upload yet. Add a CORS rule allowing uploads (PUT) from ${origin}.`,
    });
  } catch {
    steps.push({ id: "uploads", ok: false, message: "Couldn't ask the bucket about uploads (CORS)." });
  }

  await fetchImpl(await client.sign(objectUrl, { method: "DELETE" })).catch(() => null);
  return { ok: steps.every((s) => s.ok), steps };
}
