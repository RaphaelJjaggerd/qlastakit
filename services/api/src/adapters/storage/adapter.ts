// The storage adapters (PRD 2.4): `fake` (in memory, the default in dev, tests and CI) and `s3`
// (R2 in production, a local S3 container in dev). They implement core's StorageAdapter; only
// this file knows the AWS SDK.
import {
  CreateBucketCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
  PutBucketPolicyCommand,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { StorageAdapter } from "@qlastakit/core";
import type { Env } from "../../env";

// Short expiry: the browser uploads straight after signing.
const SIGN_SECONDS = 60;

export interface FakeStorage extends StorageAdapter {
  /** Test helper: stores an object as if the browser had PUT it. */
  put(key: string, object: { size: number; contentType: string }): void;
  /** Test helper: whether an object exists at the key. */
  has(key: string): boolean;
  /** Stores the bytes a browser PUT to the signed URL (served by the API's fake-storage route). */
  receive(key: string, bytes: Buffer, contentType: string): void;
  /** The bytes and type stored by `receive`, for the fake-storage read route. */
  read(key: string): { bytes: Buffer; contentType: string } | null;
}

export function createFakeStorageAdapter(options: { publicBase: string }): FakeStorage {
  const objects = new Map<string, { size: number; contentType: string; bytes?: Buffer }>();
  return {
    async signUpload({ key, contentType }) {
      return {
        uploadUrl: `${options.publicBase}/${key}?fake_upload=1&type=${encodeURIComponent(contentType)}`,
      };
    },
    async head(key) {
      const object = objects.get(key);
      return object ? { size: object.size, contentType: object.contentType } : null;
    },
    async remove(key) {
      objects.delete(key);
    },
    publicUrl: (key) => `${options.publicBase}/${key}`,
    put: (key, object) => void objects.set(key, object),
    has: (key) => objects.has(key),
    receive: (key, bytes, contentType) =>
      void objects.set(key, { size: bytes.length, contentType, bytes }),
    read(key) {
      const object = objects.get(key);
      return object?.bytes ? { bytes: object.bytes, contentType: object.contentType } : null;
    },
  };
}

/** Whether the adapter is the in-memory fake (only it has a route to PUT to and read from). */
export function isFakeStorage(adapter: StorageAdapter): adapter is FakeStorage {
  return "receive" in adapter;
}

/**
 * Bucket setup for a local S3 container: creates the bucket if missing and lets anyone read its
 * objects (avatars and logos are public, PRD 2.4). Safe to run twice; returns whether it created.
 */
export async function initBucket(client: S3Client, bucket: string): Promise<{ created: boolean }> {
  let created = true;
  try {
    await client.send(new CreateBucketCommand({ Bucket: bucket }));
  } catch (err) {
    const name = (err as { name?: string }).name;
    if (name !== "BucketAlreadyOwnedByYou" && name !== "BucketAlreadyExists") throw err;
    created = false;
  }
  await client.send(
    new PutBucketPolicyCommand({
      Bucket: bucket,
      Policy: JSON.stringify({
        Version: "2012-10-17",
        Statement: [
          {
            Effect: "Allow",
            Principal: "*",
            Action: ["s3:GetObject"],
            Resource: [`arn:aws:s3:::${bucket}/*`],
          },
        ],
      }),
    }),
  );
  return { created };
}

export function createS3StorageAdapter(options: {
  client: S3Client;
  bucket: string;
  publicBase: string;
}): StorageAdapter {
  const { client, bucket, publicBase } = options;
  return {
    async signUpload({ key, contentType }) {
      const uploadUrl = await getSignedUrl(
        client,
        new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: contentType }),
        // Without signableHeaders only `host` is signed and any content type would be accepted.
        { expiresIn: SIGN_SECONDS, signableHeaders: new Set(["content-type"]) },
      );
      return { uploadUrl };
    },
    async head(key) {
      try {
        const out = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
        return { size: out.ContentLength ?? 0, contentType: out.ContentType ?? null };
      } catch (err) {
        if (err instanceof S3ServiceException && err.$metadata.httpStatusCode === 404) return null;
        throw err;
      }
    },
    async remove(key) {
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    },
    publicUrl: (key) => `${publicBase}/${key}`,
  };
}

export function createS3Client(
  env: Pick<Env, "S3_ENDPOINT" | "S3_REGION" | "S3_ACCESS_KEY_ID" | "S3_SECRET_ACCESS_KEY">,
): S3Client {
  return new S3Client({
    endpoint: env.S3_ENDPOINT,
    region: env.S3_REGION,
    credentials: { accessKeyId: env.S3_ACCESS_KEY_ID!, secretAccessKey: env.S3_SECRET_ACCESS_KEY! },
    // Local containers serve buckets by path, not by subdomain.
    forcePathStyle: true,
    // The SDK's default adds a checksum to the signed URL that other S3 APIs may not expect.
    requestChecksumCalculation: "WHEN_REQUIRED",
  });
}

export function createStorageAdapter(
  env: Pick<
    Env,
    | "STORAGE_ADAPTER"
    | "BETTER_AUTH_URL"
    | "S3_ENDPOINT"
    | "S3_REGION"
    | "S3_BUCKET"
    | "S3_ACCESS_KEY_ID"
    | "S3_SECRET_ACCESS_KEY"
    | "S3_PUBLIC_URL"
  >,
): StorageAdapter {
  if (env.STORAGE_ADAPTER === "s3") {
    // loadEnv guarantees the keys when the adapter is selected.
    return createS3StorageAdapter({
      client: createS3Client(env),
      bucket: env.S3_BUCKET!,
      publicBase: env.S3_PUBLIC_URL!.replace(/\/$/, ""),
    });
  }
  // Served by the API's own /api/fake-storage route (see app.ts), through the web proxy in dev.
  return createFakeStorageAdapter({ publicBase: `${env.BETTER_AUTH_URL}/api/fake-storage` });
}
