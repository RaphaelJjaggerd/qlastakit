// HTTP layer only. The demo chat streams over SSE and is left out of the OpenAPI spec: the
// web page uses the AI SDK's chat hook, which makes its own request (PRD 3.3). The daily
// message cap arrives in 3.6.
import { Body, Controller, Inject, Post, Res, UseGuards } from "@nestjs/common";
import { ApiExcludeController } from "@nestjs/swagger";
import { CodedError } from "@qlastakit/core";
import { convertToModelMessages, streamText, type LanguageModel, type UIMessage } from "ai";
import type { Response } from "express";
import { AI_MODEL } from "../../adapters/ai/ai.module";
import { SessionGuard } from "../../auth/session.guard";

const MAX_MESSAGES = 50;

@ApiExcludeController()
@Controller("chat")
@UseGuards(SessionGuard)
export class ChatController {
  constructor(@Inject(AI_MODEL) private readonly model: LanguageModel) {}

  @Post()
  async chat(@Body() body: { messages?: UIMessage[] }, @Res() res: Response) {
    const messages = body?.messages;
    if (!Array.isArray(messages) || messages.length === 0 || messages.length > MAX_MESSAGES)
      throw new CodedError("validation_error", "Send between 1 and 50 messages");
    const result = streamText({
      model: this.model,
      messages: await convertToModelMessages(messages),
    });
    await result.pipeUIMessageStreamToResponse(res);
  }
}
