// The job pattern (2.2), proven with a test job on real Postgres: a failed job is retried,
// and a job that runs twice has its effect once because the effect dedupes on the job id.
import { afterEach, describe, expect, it } from "vitest";
import { testUrl } from "../../test/urls";
import { JobsService } from "./jobs.service";

const started: JobsService[] = [];
function startJobs() {
  const jobs = new JobsService({ DATABASE_URL: testUrl });
  started.push(jobs);
  return jobs;
}
afterEach(async () => {
  await Promise.all(started.splice(0).map((j) => j.onApplicationShutdown()));
});

async function waitFor(check: () => boolean, ms = 15_000) {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error("timed out waiting for the job");
    await new Promise((r) => setTimeout(r, 100));
  }
}

// Stands in for Resend: performs an effect once per idempotency key.
function fakeProvider() {
  const done = new Map<string, string>();
  return {
    done,
    perform(key: string, value: string) {
      if (!done.has(key)) done.set(key, value);
    },
  };
}

describe("jobs", { timeout: 30_000 }, () => {
  it("retries a failed job until it succeeds", async () => {
    const jobs = startJobs();
    let runs = 0;
    await jobs.register<{ n: number }>(
      "test-retry",
      async () => {
        runs += 1;
        if (runs < 3) throw new Error("boom");
      },
      { retryLimit: 3, retryDelay: 1 },
    );
    await jobs.start();
    await jobs.send("test-retry", { n: 1 });
    await waitFor(() => runs === 3);
    expect(runs).toBe(3);
  });

  it("gives up after the retry limit", async () => {
    const jobs = startJobs();
    let runs = 0;
    await jobs.register(
      "test-give-up",
      async () => {
        runs += 1;
        throw new Error("always");
      },
      { retryLimit: 1, retryDelay: 1 },
    );
    await jobs.start();
    await jobs.send("test-give-up", {});
    await waitFor(() => runs === 2);
    // Longer than the next backoff (retryDelay 1 s, doubling: 2 s); raise it if that grows.
    await new Promise((r) => setTimeout(r, 3000));
    expect(runs).toBe(2);
  });

  it("follows the retry limit in code, not the one the queue was first created with", async () => {
    // First registration creates the queue row with no retries.
    const first = startJobs();
    await first.register("test-reconfig", async () => {}, { retryLimit: 0, retryDelay: 1 });
    await first.start();
    await first.onApplicationShutdown();

    // A fresh service on the same database registers the same queue with one retry.
    const second = startJobs();
    let runs = 0;
    await second.register(
      "test-reconfig",
      async () => {
        runs += 1;
        throw new Error("always");
      },
      { retryLimit: 1, retryDelay: 1 },
    );
    await second.start();
    await second.send("test-reconfig", {});
    await waitFor(() => runs === 2);
    await new Promise((r) => setTimeout(r, 3000));
    expect(runs).toBe(2);
  });

  it("has the effect once when a job runs twice, because the key is the job id", async () => {
    const jobs = startJobs();
    const provider = fakeProvider();
    const keys: string[] = [];
    await jobs.register<{ to: string }>(
      "test-twice",
      async (data, { idempotencyKey }) => {
        keys.push(idempotencyKey);
        provider.perform(idempotencyKey, data.to);
        // The effect happened, then the job failed (a crash before it was marked done),
        // so pg-boss runs the same job again.
        if (keys.length === 1) throw new Error("failed after the effect");
      },
      { retryLimit: 2, retryDelay: 1 },
    );
    await jobs.start();
    const id = await jobs.send("test-twice", { to: "a@example.com" });
    await waitFor(() => keys.length === 2);
    expect(keys).toEqual([id, id]);
    expect([...provider.done.entries()]).toEqual([[id, "a@example.com"]]);
  });
});
