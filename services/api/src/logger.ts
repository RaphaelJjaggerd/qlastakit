// Routes Nest's own logger (boot messages, framework warnings, `new Logger()` calls)
// through pino, so the API has one log shape (PRD 2.2).
import type { LoggerService } from "@nestjs/common";
import type { Logger } from "pino";

export class PinoNestLogger implements LoggerService {
  constructor(private readonly logger: Logger) {}

  log(message: unknown, ...rest: unknown[]) {
    this.write("info", message, rest);
  }
  error(message: unknown, ...rest: unknown[]) {
    this.write("error", message, rest);
  }
  warn(message: unknown, ...rest: unknown[]) {
    this.write("warn", message, rest);
  }
  debug(message: unknown, ...rest: unknown[]) {
    this.write("debug", message, rest);
  }
  verbose(message: unknown, ...rest: unknown[]) {
    this.write("trace", message, rest);
  }

  // Nest passes the context (class name) last, and for errors a stack before it.
  private write(
    level: "info" | "error" | "warn" | "debug" | "trace",
    message: unknown,
    rest: unknown[],
  ) {
    const context = typeof rest.at(-1) === "string" ? (rest.pop() as string) : undefined;
    const extra = rest.length > 0 ? { detail: rest } : {};
    if (message instanceof Error) {
      this.logger[level]({ context, err: message, ...extra }, message.message);
    } else {
      this.logger[level]({ context, ...extra }, String(message));
    }
  }
}
