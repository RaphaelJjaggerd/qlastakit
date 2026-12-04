// sendEmail as a job (PRD 2.4): every send is a pg-boss job in every environment. The job
// renders the template and hands it to the adapter with the job id as idempotency key, so
// a retry or a second run does not send twice.
import { Inject, Injectable, type OnModuleInit } from "@nestjs/common";
import type { EmailRequest, SendEmail } from "@qlastakit/core";
import { renderEmail } from "@qlastakit/email";
import { jobIdForKey } from "../../jobs/job-id";
import { type JobOptions, JobsService } from "../../jobs/jobs.service";
import type { EmailAdapter } from "./adapter";

export const EMAIL_ADAPTER = Symbol("EMAIL_ADAPTER");
export const SEND_EMAIL_JOB = "send-email";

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
