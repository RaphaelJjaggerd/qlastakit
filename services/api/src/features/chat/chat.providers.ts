// Binds the database and the env's daily cap into core's `takeAiMessage`.
import { takeAiMessage } from "@qlastakit/core";
import { AI_DAILY_CAP } from "../../adapters/ai/ai.module";
import { getDb } from "../../db";

export const CHAT_CAP = Symbol("CHAT_CAP");

export type ChatCap = (userId: string) => Promise<void>;

export const chatCapProvider = {
  provide: CHAT_CAP,
  inject: [AI_DAILY_CAP],
  // getDb() runs per call, so building the app (and the spec export) needs no database.
  useFactory: (dailyCap: number): ChatCap => {
    return (userId) => takeAiMessage(getDb(), userId, dailyCap);
  },
};
