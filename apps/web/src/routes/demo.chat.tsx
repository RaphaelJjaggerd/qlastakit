import { createFileRoute } from "@tanstack/react-router";
import { protect } from "@/access";
import { ChatPage } from "@/features/demo/chat-page";

// Demo only: projects delete /demo/* (PRD 2.5).
export const Route = createFileRoute("/demo/chat")({
  ...protect("demo-chat", [], { headerKey: "chat.title", container: "contained" }),
  component: () => <ChatPage />,
});
