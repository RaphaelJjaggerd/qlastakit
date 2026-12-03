import { Module } from "@nestjs/common";
import { ChatController } from "./chat.controller";
import { chatCapProvider } from "./chat.providers";

@Module({ controllers: [ChatController], providers: [chatCapProvider] })
export class ChatModule {}
