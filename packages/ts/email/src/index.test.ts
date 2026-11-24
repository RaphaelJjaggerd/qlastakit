import { describe, expect, it } from "vitest";
import { renderEmail } from "./index";

describe("renderEmail", () => {
  it("renders the verification email with its link in HTML and text", async () => {
    const url = "https://app.example/verify?token=abc";
    const out = await renderEmail({
      to: "a@example.com",
      template: "verify-email",
      data: { url },
      idempotencyKey: "k",
    });
    expect(out.subject).toBe("Confirm your email address");
    expect(out.links).toEqual([url]);
    expect(out.html).toContain(url);
    expect(out.html).toContain("<html");
    expect(out.text).toContain(url);
    expect(out.text).not.toContain("<");
  });
});
