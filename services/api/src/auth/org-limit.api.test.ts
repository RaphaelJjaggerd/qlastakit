// Org creation limit (PRD 2.3): the limit counts every membership, the personal org included.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createOrg, signUpUser } from "../../test/auth";
import { startApp } from "../../test/harness";
import { loadEnv } from "../env";

let app: Awaited<ReturnType<typeof startApp>>;
beforeAll(async () => {
  app = await startApp({ env: { ...loadEnv(), ORGANIZATION_LIMIT: 2 } });
});
afterAll(() => app.close());

describe("organization limit", () => {
  it("refuses a creation past the limit, counting the personal org", async () => {
    const { cookie } = await signUpUser(app.baseUrl);

    expect((await createOrg(app.baseUrl, cookie, "second")).status).toBe(200);

    const third = await createOrg(app.baseUrl, cookie, "third");
    expect(third.status).toBe(403);
    expect(third.body.code).toBe("YOU_HAVE_REACHED_THE_MAXIMUM_NUMBER_OF_ORGANIZATIONS");
  });
});
