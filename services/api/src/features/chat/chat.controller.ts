// HTTP layer only. The demo chat streams over SSE and is left out of the OpenAPI spec: the
// web page uses the AI SDK's chat hook, which makes its own request (PRD 3.3). Each request
// counts one message against the user's daily cap (PRD 2.4, core `takeAiMessage`).
import { Body, Controller, Inject, Post, Res, UseGuards } from "@nestjs/common";
import { ApiExcludeController } from "@nestjs/swagger";
import { CodedError, type OrgContext } from "@qlastakit/core";
import {
  convertToModelMessages,
  streamText,
  validateUIMessages,
  type LanguageModel,
  type UIMessage,
} from "ai";
import type { Response } from "express";
import { AI_MODEL } from "../../adapters/ai/ai.module";
import { Org, SessionGuard } from "../../auth/session.guard";
import { CHAT_CAP, type ChatCap } from "./chat.providers";

const MAX_MESSAGES = 50;

@ApiExcludeController()
@Controller("chat")
@UseGuards(SessionGuard)
export class ChatController {
  constructor(
    @Inject(AI_MODEL) private readonly model: LanguageModel,
    @Inject(CHAT_CAP) private readonly takeMessage: ChatCap,
  ) {}

  @Post()
  async chat(
    @Org() ctx: OrgContext,
    @Body() body: { messages?: UIMessage[] },
    @Res() res: Response,
  ) {
    const messages = body?.messages;
    if (!Array.isArray(messages) || messages.length === 0 || messages.length > MAX_MESSAGES)
      throw new CodedError("validation_error", "Send between 1 and 50 messages");
    let valid: UIMessage[];
    try {
      valid = await validateUIMessages({ messages });
    } catch {
      throw new CodedError("validation_error", "Messages are not valid chat messages");
    }
    // After validation, so a malformed request costs the user nothing.
    await this.takeMessage(ctx.userId);
    const result = streamText({
      model: this.model,
      messages: await convertToModelMessages(valid),
    });
    await result.pipeUIMessageStreamToResponse(res);
  }
}
