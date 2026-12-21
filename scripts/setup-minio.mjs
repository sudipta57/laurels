// Creates the dev bucket in local MinIO and makes its files publicly readable.
// Matches docker-compose.dev.yml. Prints the S3_* settings to put in .env.
import { AwsClient } from "../apps/web/node_modules/aws4fetch/dist/aws4fetch.esm.mjs";

const endpoint = process.env.S3_ENDPOINT ?? "http://localhost:9000";
const bucket = process.env.S3_BUCKET ?? "laurels";
const client = new AwsClient({
  accessKeyId: process.env.S3_ACCESS_KEY_ID ?? "laurelsdev",
  secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? "laurelsdevsecret",
  service: "s3",
  region: "us-east-1",
});

const made = await client.fetch(`${endpoint}/${bucket}`, { method: "PUT" });
if (!made.ok && made.status !== 409) throw new Error(`create bucket: ${made.status} ${await made.text()}`);

const policy = {
  Version: "2012-10-17",
  Statement: [{ Effect: "Allow", Principal: { AWS: ["*"] }, Action: ["s3:GetObject"], Resource: [`arn:aws:s3:::${bucket}/*`] }],
};
const pol = await client.fetch(`${endpoint}/${bucket}?policy`, { method: "PUT", body: JSON.stringify(policy) });
if (!pol.ok) throw new Error(`bucket policy: ${pol.status} ${await pol.text()}`);

console.log(`Bucket "${bucket}" ready. Add to .env:
S3_ENDPOINT=${endpoint}
S3_BUCKET=${bucket}
S3_REGION=us-east-1
S3_ACCESS_KEY_ID=laurelsdev
S3_SECRET_ACCESS_KEY=laurelsdevsecret
S3_PUBLIC_URL=${endpoint}/${bucket}`);
