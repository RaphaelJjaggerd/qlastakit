// The email adapter interface and the two adapters (PRD 2.4). The adapter receives an
// already rendered email plus the idempotency key (the send job's id) and must make the
// send happen once per key: Resend dedupes on the `Idempotency-Key` header, the console
// adapter names its file by the key so a second run overwrites.
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { RenderedEmail } from "@qlastakit/email";
import type { Env } from "../../env";

export type OutgoingEmail = RenderedEmail & { to: string; idempotencyKey: string };

export type EmailAdapter = {
  send(email: OutgoingEmail): Promise<void>;
};

// One line (to, subject, every link) to `log`, and the full HTML saved as <dir>/<key>.html
// with a header comment naming the recipient, so humans open it in a browser and tests
// find their own mail by address.
export function createConsoleAdapter(options: {
  dir: string;
  log: (line: string) => void;
}): EmailAdapter {
  return {
    async send({ to, subject, html, links, idempotencyKey }) {
      await mkdir(options.dir, { recursive: true });
      const header = `<!-- to: ${to} -->\n<!-- subject: ${subject} -->\n`;
      await writeFile(join(options.dir, `${idempotencyKey}.html`), header + html);
      options.log(`email to ${to}: "${subject}" ${links.join(" ")}`.trim());
    },
  };
}

// Newest saved console email addressed to `to`, or undefined. Tests poll this: every test
// uses its own recipient address.
export async function findConsoleEmail(dir: string, to: string): Promise<string | undefined> {
  const names = await readdir(dir).catch(() => [] as string[]);
  const found: { html: string; at: number }[] = [];
  for (const name of names.filter((n) => n.endsWith(".html"))) {
    const html = await readFile(join(dir, name), "utf8");
    if (html.startsWith(`<!-- to: ${to} -->`)) {
      found.push({ html, at: (await stat(join(dir, name))).mtimeMs });
    }
  }
  return found.sort((a, b) => b.at - a.at)[0]?.html;
}

export function createResendAdapter(options: {
  apiKey: string;
  from: string;
  fetch?: typeof fetch;
}): EmailAdapter {
  const doFetch = options.fetch ?? fetch;
  return {
    async send({ to, subject, html, text, idempotencyKey }) {
      const res = await doFetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${options.apiKey}`,
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify({ from: options.from, to, subject, html, text }),
      });
      // Any non-2xx throws, so the job is retried with the same key. That includes a
      // permanent refusal (422 bad from, 403 unverified domain): it is retried three times
      // before the job fails, which is accepted for v1.
      if (!res.ok) throw new Error(`Resend refused the email (${res.status}): ${await res.text()}`);
    },
  };
}

export function createEmailAdapter(
  env: Pick<Env, "EMAIL_ADAPTER" | "EMAIL_CONSOLE_DIR" | "EMAIL_FROM" | "RESEND_API_KEY">,
  log: (line: string) => void,
): EmailAdapter {
  if (env.EMAIL_ADAPTER === "resend") {
    // loadEnv guarantees both when the adapter is selected.
    return createResendAdapter({ apiKey: env.RESEND_API_KEY!, from: env.EMAIL_FROM! });
  }
  return createConsoleAdapter({ dir: env.EMAIL_CONSOLE_DIR, log });
}
