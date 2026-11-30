// Email interfaces (PRD 2.4). Core asks for an email by template name and typed data; the
// API queues the send as a job, renders the template from @qlastakit/email and hands it to
// an adapter. Core never imports the email package or React.

// Every template and the data it needs. A new template adds a line here and a renderer in
// packages/ts/email.
export type EmailTemplates = {
  "verify-email": { url: string };
  "reset-password": { url: string };
  invitation: { url: string; organizationName: string; inviterName: string };
};

export type EmailTemplateName = keyof EmailTemplates;

export type EmailRequest<T extends EmailTemplateName = EmailTemplateName> = {
  [K in T]: { to: string; template: K; data: EmailTemplates[K]; idempotencyKey: string };
}[T];

// The caller always passes an idempotency key (PRD 2.4): the id of the job it runs in, or
// any stable string for the thing being sent. The same key queues one send, however often
// it is called, so a caller that runs twice does not email twice. The key dedupes for as
// long as the job queue keeps the send job, so a caller that wants a second, real email
// (such as "resend verification") must pass a new key.
// Queues one email. Resolves once the send job is queued, not when the email is out.
export type SendEmail = (request: EmailRequest) => Promise<void>;
