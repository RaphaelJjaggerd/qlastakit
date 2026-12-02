// Creates the bucket on the S3 API in env and lets anyone read its objects (avatars and logos
// are public, PRD 2.4). Safe to run twice. `pnpm storage:init` after `pnpm storage:up`; on R2
// the bucket and its public domain are made in Cloudflare instead.
import { CreateBucketCommand, PutBucketPolicyCommand } from "@aws-sdk/client-s3";
import { createS3Client } from "./adapters/storage/adapter";
import { loadEnv } from "./env";

const env = loadEnv();
if (env.STORAGE_ADAPTER !== "s3") throw new Error("Set STORAGE_ADAPTER=s3 first");
const client = createS3Client(env);
const Bucket = env.S3_BUCKET!;

try {
  await client.send(new CreateBucketCommand({ Bucket }));
  console.log(`created bucket ${Bucket}`);
} catch (err) {
  const name = (err as { name?: string }).name;
  if (name !== "BucketAlreadyOwnedByYou" && name !== "BucketAlreadyExists") throw err;
  console.log(`bucket ${Bucket} already exists`);
}

await client.send(
  new PutBucketPolicyCommand({
    Bucket,
    Policy: JSON.stringify({
      Version: "2012-10-17",
      Statement: [
        {
          Effect: "Allow",
          Principal: "*",
          Action: ["s3:GetObject"],
          Resource: [`arn:aws:s3:::${Bucket}/*`],
        },
      ],
    }),
  }),
);
console.log("public read policy set");
