// The AI adapter (PRD 2.4): a function returning an AI SDK language model chosen by env.
// `fake` is the SDK's own mock model and makes no network call; `openai-compatible` talks to
// any OpenAI-compatible endpoint (OpenRouter included) by base URL, key and model.
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { LanguageModel } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import type { Env } from "../../env";

export const FAKE_AI_REPLY = "Hello from the fake model.";

function createFakeModel() {
  const words = FAKE_AI_REPLY.split(" ");
  return new MockLanguageModelV4({
    doStream: async () => ({
      stream: new ReadableStream({
        start(controller) {
          controller.enqueue({ type: "stream-start", warnings: [] });
          controller.enqueue({ type: "text-start", id: "t1" });
          words.forEach((w, i) =>
            controller.enqueue({
              type: "text-delta",
              id: "t1",
              delta: i === 0 ? w : ` ${w}`,
            }),
          );
          controller.enqueue({ type: "text-end", id: "t1" });
          controller.enqueue({
            type: "finish",
            finishReason: { unified: "stop", raw: "stop" },
            usage: {
              inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
              outputTokens: { total: words.length, text: words.length, reasoning: 0 },
            },
          });
          controller.close();
        },
      }),
    }),
  });
}

export function createAiModel(env: Env): LanguageModel {
  if (env.AI_ADAPTER === "fake") return createFakeModel();
  return createOpenAICompatible({
    name: "chat",
    baseURL: env.AI_BASE_URL!,
    apiKey: env.AI_API_KEY!,
  })(env.AI_MODEL);
}
