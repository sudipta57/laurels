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
  publicUrl(key: string): string;
}

/** S3-compatible storage (Cloudflare R2, AWS S3, MinIO…) using path-style URLs. */
export function createS3Storage(cfg: StorageConfig): Storage {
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
      const res = await client.fetch(objectUrl(key), { method: "HEAD" });
      if (!res.ok) return null;
      return {
        size: Number(res.headers.get("content-length") ?? "0"),
        contentType: (res.headers.get("content-type") ?? "").split(";")[0]!.trim(),
      };
    },
    publicUrl(key) {
      return `${cfg.publicUrl.replace(/\/+$/, "")}/${key}`;
    },
  };
}
