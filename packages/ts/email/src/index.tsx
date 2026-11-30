// React Email templates (PRD 2.4). `renderEmail` turns a template name and its typed data
// into subject, HTML, plain text and the links the email carries. Core names templates and
// their data (`EmailTemplates`); this package holds the markup and is used only by the API.
import type { EmailRequest, EmailTemplateName, EmailTemplates } from "@qlastakit/core";
import { Body, Button, Container, Html, Preview, render, Text } from "@react-email/components";
import type { ReactElement } from "react";

export type RenderedEmail = {
  subject: string;
  html: string;
  text: string;
  // Every link in the email, for the console adapter's one-line output.
  links: string[];
};

type Template<T extends EmailTemplateName> = (data: EmailTemplates[T]) => {
  subject: string;
  element: ReactElement;
  links: string[];
};

function VerifyEmail({ url }: EmailTemplates["verify-email"]) {
  return (
    <Html>
      <Preview>Confirm your email address</Preview>
      <Body>
        <Container>
          <Text>Confirm your email address to finish signing up.</Text>
          <Button href={url}>Confirm email</Button>
        </Container>
      </Body>
    </Html>
  );
}

function ResetPassword({ url }: EmailTemplates["reset-password"]) {
  return (
    <Html>
      <Preview>Reset your password</Preview>
      <Body>
        <Container>
          <Text>
            Someone asked to reset the password for this address. If it was you, use the button.
          </Text>
          <Button href={url}>Reset password</Button>
          <Text>If it was not you, ignore this email. Your password stays as it is.</Text>
        </Container>
      </Body>
    </Html>
  );
}

function Invitation({ url, organizationName, inviterName }: EmailTemplates["invitation"]) {
  return (
    <Html>
      <Preview>{`Join ${organizationName}`}</Preview>
      <Body>
        <Container>
          <Text>{`${inviterName} invited you to join ${organizationName}.`}</Text>
          <Button href={url}>Accept invitation</Button>
        </Container>
      </Body>
    </Html>
  );
}

const templates: { [T in EmailTemplateName]: Template<T> } = {
  invitation: (data) => ({
    subject: `Join ${data.organizationName}`,
    element: <Invitation {...data} />,
    links: [data.url],
  }),
  "reset-password": (data) => ({
    subject: "Reset your password",
    element: <ResetPassword {...data} />,
    links: [data.url],
  }),
  "verify-email": (data) => ({
    subject: "Confirm your email address",
    element: <VerifyEmail {...data} />,
    links: [data.url],
  }),
};

export async function renderEmail(request: EmailRequest): Promise<RenderedEmail> {
  // The request is a union keyed by template name; one cast joins a name to its template.
  const build = templates[request.template] as Template<EmailTemplateName>;
  const { subject, element, links } = build(request.data);
  const [html, text] = await Promise.all([render(element), render(element, { plainText: true })]);
  return { subject, html, text, links };
}
