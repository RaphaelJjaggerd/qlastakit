// Org creation limit (PRD 2.3): the limit counts every membership, the personal org included.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { signUpUser } from "../../test/auth";
import { startApp } from "../../test/harness";
import { loadEnv } from "../env";

let app: Awaited<ReturnType<typeof startApp>>;
beforeAll(async () => {
  app = await startApp({ env: { ...loadEnv(), ORGANIZATION_LIMIT: 2 } });
});
afterAll(() => app.close());

async function createOrg(cookie: string, name: string) {
  const res = await fetch(`${app.baseUrl}/auth/organization/create`, {
    method: "POST",
    headers: { cookie, "content-type": "application/json", origin: new URL(app.baseUrl).origin },
    body: JSON.stringify({ name, slug: `${name}-${Math.random().toString(16).slice(2, 10)}` }),
  });
  return { status: res.status, body: (await res.json()) as { code?: string } };
}

describe("organization limit", () => {
  it("refuses a creation past the limit, counting the personal org", async () => {
    const { cookie } = await signUpUser(app.baseUrl);

    expect((await createOrg(cookie, "second")).status).toBe(200);

    const third = await createOrg(cookie, "third");
    expect(third.status).toBe(403);
    expect(third.body.code).toBe("YOU_HAVE_REACHED_THE_MAXIMUM_NUMBER_OF_ORGANIZATIONS");
  });
});
