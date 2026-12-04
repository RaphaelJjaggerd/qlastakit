// The storage adapters and env rules (PRD 2.4). The S3 adapter is checked offline: signing
// needs no network, so the signed URL is inspected. A real container run is the card's runtime
// check, not a CI test.
import { describe, expect, it } from "vitest";
import { loadEnv } from "../../env";
import { testEnv } from "../../../test/urls";
import { createFakeStorageAdapter, createS3Client, createS3StorageAdapter } from "./adapter";

describe("s3 adapter signing", () => {
  const env = {
    S3_ENDPOINT: "http://localhost:9000",
    S3_REGION: "us-east-1",
    S3_ACCESS_KEY_ID: "k",
    S3_SECRET_ACCESS_KEY: "s",
  };
  const adapter = createS3StorageAdapter({
    client: createS3Client(env),
    bucket: "b",
    publicBase: "http://localhost:9000/b",
  });

  it("signs a 60 second PUT for the key with the content type signed in", async () => {
    const { uploadUrl } = await adapter.signUpload({ key: "avatars/u1", contentType: "image/png" });
    const url = new URL(uploadUrl);
    expect(url.pathname).toBe("/b/avatars/u1");
    expect(url.searchParams.get("X-Amz-Expires")).toBe("60");
    expect(url.searchParams.get("X-Amz-SignedHeaders")).toBe("content-type;host");
  });

  it("builds the public URL from the public base", () => {
    expect(adapter.publicUrl("org-logos/o1")).toBe("http://localhost:9000/b/org-logos/o1");
  });
});

describe("fake adapter", () => {
  it("heads, removes and forgets objects", async () => {
    const fake = createFakeStorageAdapter({ publicBase: "http://x" });
    expect(await fake.head("a")).toBeNull();
    fake.put("a", { size: 5, contentType: "image/png" });
    expect(await fake.head("a")).toEqual({ size: 5, contentType: "image/png" });
    await fake.remove("a");
    expect(await fake.head("a")).toBeNull();
  });
});

describe("storage env", () => {
  const base = testEnv();
  it("boots from the .env.example values alone, on the fake adapter", () => {
    expect(loadEnv(base).STORAGE_ADAPTER).toBe("fake");
  });
  it("requires the S3 keys when s3 is selected", () => {
    const { S3_BUCKET: _b, S3_ACCESS_KEY_ID: _k, ...without } = base;
    expect(() => loadEnv({ ...without, STORAGE_ADAPTER: "s3" })).toThrow(/S3_BUCKET/);
    expect(loadEnv({ ...base, STORAGE_ADAPTER: "s3" }).STORAGE_ADAPTER).toBe("s3");
  });
  it("refuses the fake adapter in production", () => {
    const prod = {
      ...base,
      NODE_ENV: "production",
      EMAIL_ADAPTER: "resend",
      EMAIL_FROM: "a@b.c",
      RESEND_API_KEY: "k",
      PAYMENTS_ADAPTER: "stripe",
      STRIPE_SECRET_KEY: "k",
      STRIPE_PRICE_PRO_MONTHLY: "1",
      STRIPE_PRICE_PRO_YEARLY: "2",
      STRIPE_PRICE_ONE_TIME: "3",
      STRIPE_WEBHOOK_SECRET: "w",
      AI_ADAPTER: "openai-compatible",
      AI_API_KEY: "k",
    };
    expect(() => loadEnv(prod)).toThrow(/STORAGE_ADAPTER/);
    expect(loadEnv({ ...prod, STORAGE_ADAPTER: "s3" }).STORAGE_ADAPTER).toBe("s3");
  });
});
