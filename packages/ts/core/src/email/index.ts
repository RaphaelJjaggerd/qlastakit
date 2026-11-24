// Email interfaces (PRD 2.4). Core asks for an email by template name and typed data; the
// API queues the send as a job, renders the template from @qlastakit/email and hands it to
// an adapter. Core never imports the email package or React.

// Every template and the data it needs. A new template adds a line here and a renderer in
// packages/ts/email.
export type EmailTemplates = {
  "verify-email": { url: string };
};

export type EmailTemplateName = keyof EmailTemplates;

export type EmailRequest<T extends EmailTemplateName = EmailTemplateName> = {
  [K in T]: { to: string; template: K; data: EmailTemplates[K] };
}[T];

// Queues one email. Resolves once the send job is queued, not when the email is out.
export type SendEmail = (request: EmailRequest) => Promise<void>;
