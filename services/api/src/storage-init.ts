// Creates the bucket on the S3 API in env and lets anyone read its objects (avatars and logos
// are public, PRD 2.4). Safe to run twice. Needs STORAGE_ADAPTER=s3 in `.env` (or the shell) and
// the container up (`pnpm db:up`); on R2 the bucket and its public domain are made in
// Cloudflare instead.
import { createS3Client, initBucket } from "./adapters/storage/adapter";
import { loadEnv } from "./env";

const env = loadEnv();
if (env.STORAGE_ADAPTER !== "s3") throw new Error("Set STORAGE_ADAPTER=s3 first");
const { created } = await initBucket(createS3Client(env), env.S3_BUCKET!);
console.log(created ? `created bucket ${env.S3_BUCKET}` : `bucket ${env.S3_BUCKET} already exists`);
console.log("public read policy set");
