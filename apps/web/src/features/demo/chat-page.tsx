// The AI chat demo (PRD 2.5). No saved chats. The chat hook makes its own streaming request to
// /api/chat: the second exception to the generated-client rule, limited to /demo/* (PRD 3.3).
// Projects delete /demo/*.
import { useChat } from "@ai-sdk/react";
import { Button, Input } from "@qlastakit/ui";
import { DefaultChatTransport } from "ai";
import { useState } from "react";
import { useTranslation } from "react-i18next";

const transport = new DefaultChatTransport({ api: "/api/chat" });

export function ChatPage() {
  const { t } = useTranslation();
  const { messages, sendMessage, status, error } = useChat({ transport });
  const [text, setText] = useState("");
  const busy = status === "submitted" || status === "streaming";

  return (
    <div className="max-w-xl space-y-4">
      <ul className="space-y-2" aria-live="polite" data-testid="chat-messages">
        {messages.map((m) => (
          <li key={m.id} data-role={m.role} className="text-sm">
            <span className="font-medium">
              {m.role === "user" ? t("chat.you") : t("chat.assistant")}:{" "}
            </span>
            {m.parts.map((p, i) => (p.type === "text" ? <span key={i}>{p.text}</span> : null))}
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {/* The hook throws an APICallError carrying the response status (ai@7 source,
              ui/create-ui-api-call-error.ts, read in node_modules, not the docs). */}
          {t(
            (error as { statusCode?: number }).statusCode === 429
              ? "chat.capReached"
              : "chat.error",
          )}
        </p>
      )}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const value = text.trim();
          if (!value || busy) return;
          void sendMessage({ text: value });
          setText("");
        }}
      >
        <Input
          aria-label={t("chat.input")}
          placeholder={t("chat.input")}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <Button type="submit" disabled={busy || !text.trim()}>
          {t("chat.send")}
        </Button>
      </form>
    </div>
  );
}
