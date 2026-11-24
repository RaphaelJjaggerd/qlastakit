// sendEmail as a job (PRD 2.4): every send is a pg-boss job in every environment. The job
// renders the template and hands it to the adapter with the job id as idempotency key, so
// a retry or a second run does not send twice.
import { createHash } from "node:crypto";
import { Inject, Injectable, type OnModuleInit } from "@nestjs/common";
import type { EmailRequest, SendEmail } from "@qlastakit/core";
import { renderEmail } from "@qlastakit/email";
import { type JobOptions, JobsService } from "../../jobs/jobs.service";
import type { EmailAdapter } from "./adapter";

export const EMAIL_ADAPTER = Symbol("EMAIL_ADAPTER");
export const SEND_EMAIL_JOB = "send-email";

// Fixed namespace for turning a caller's key into a job id.
const KEY_NAMESPACE = "6f1d7a52-3c5e-4b8e-9a41-2d7c0e5b9f13";

// UUID v5 (name-based): the same key always gives the same job id. pg-boss job ids must be
// UUIDs, and the id doubles as the adapter's idempotency key and the console file name,
// so a caller's key (any string) never reaches a path.
export function jobIdForKey(key: string): string {
  const hash = createHash("sha1")
    .update(Buffer.from(KEY_NAMESPACE.replace(/-/g, ""), "hex"))
    .update(key)
    .digest();
  hash[6] = (hash[6]! & 0x0f) | 0x50;
  hash[8] = (hash[8]! & 0x3f) | 0x80;
  const hex = hash.subarray(0, 16).toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

@Injectable()
export class EmailService implements OnModuleInit {
  constructor(
    @Inject(JobsService) private readonly jobs: JobsService,
    @Inject(EMAIL_ADAPTER) private readonly adapter: EmailAdapter,
  ) {}

  // Registered at module init, before the worker starts at application bootstrap.
  onModuleInit(): Promise<void> {
    return this.register();
  }

  // Options are for tests (a short retry delay); the app uses the job defaults.
  async register(options: JobOptions = {}): Promise<void> {
    await this.jobs.register<EmailRequest>(
      SEND_EMAIL_JOB,
      async (request, { idempotencyKey }) => {
        const rendered = await renderEmail(request);
        await this.adapter.send({ ...rendered, to: request.to, idempotencyKey });
      },
      options,
    );
  }

  // The core-facing function (type `SendEmail`): queues the send.
  readonly sendEmail: SendEmail = async (request) => {
    await this.jobs.send(SEND_EMAIL_JOB, request, { id: jobIdForKey(request.idempotencyKey) });
  };
}
