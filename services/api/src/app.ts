// Builds the API: everything under /api, the spec at /api/openapi.json, docs at /api/docs.
// Decorator metadata: this API uses explicit @Inject() tokens and never relies on
// emitDecoratorMetadata, so dev (tsx), Vitest and the spec export all behave the same.
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import type { INestApplication } from "@nestjs/common";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { toNodeHandler } from "better-auth/node";
import express from "express";
import { DocumentBuilder, SwaggerModule, type OpenAPIObject } from "@nestjs/swagger";
import { randomUUID } from "node:crypto";
import helmet from "helmet";
import { cleanupOpenApiDoc } from "nestjs-zod";
import { pino } from "pino";
import { pinoHttp } from "pino-http";
import type { StorageAdapter } from "@qlastakit/core";
import { AppModule } from "./app.module";
import { isFakeStorage } from "./adapters/storage/adapter";
import { STORAGE_ADAPTER } from "./adapters/storage/storage.module";
import type { Auth } from "./auth/auth";
import { AUTH } from "./auth/session.guard";
import { type Env, loadEnv } from "./env";
import { PinoNestLogger } from "./logger";

type Options = {
  env?: Env;
  // Where log lines go; tests pass their own to read them.
  logStream?: { write(line: string): void };
  // Tests pass a storage adapter they can put objects into; otherwise env picks one.
  storage?: StorageAdapter;
};

// Validates the env first (a bad env throws before anything boots), then builds the app.
export async function createApp(options: Options = {}): Promise<INestApplication> {
  const env = options.env ?? loadEnv();
  const logger = pino({ level: env.LOG_LEVEL }, options.logStream);
  // bufferLogs holds Nest's early messages until the pino logger is set, so nothing
  // prints in Nest's plain-text format.
  // Nest's body parser is off: Better Auth reads the raw body itself, so its handler is
  // mounted before express.json() below, as the Express integration page says
  // (https://www.better-auth.com/docs/integrations/express, read 2026-11-24). That page has
  // no NestJS section; `bodyParser: false` is our own choice so Nest never consumes the body.
  const app = await NestFactory.create<NestExpressApplication>(
    AppModule.forRoot(env, options.storage),
    {
      bufferLogs: true,
      bodyParser: false,
    },
  );
  app.useLogger(new PinoNestLogger(logger));
  app.setGlobalPrefix("api");
  app.use(helmet());
  // One JSON line per request, tagged with a request id that is also sent back as
  // `x-request-id` (an incoming id is reused, so a proxy's id carries through).
  app.use(
    pinoHttp({
      logger,
      genReqId: (req, res) => {
        const incoming = req.headers["x-request-id"];
        const id = typeof incoming === "string" && incoming.length <= 128 ? incoming : randomUUID();
        res.setHeader("x-request-id", id);
        return id;
      },
    }),
  );
  // CORS allowlist; empty by default, so no cross-origin caller is allowed.
  app.enableCors({ origin: env.CORS_ORIGINS });
  // Better Auth at /api/auth (PRD 2.6), with its own error shape (PRD 3.3).
  // A route, not a mount path: a mount would strip the prefix Better Auth matches on.
  app
    .getHttpAdapter()
    .getInstance()
    .all("/api/auth/*splat", toNodeHandler(app.get<Auth>(AUTH)));
  // Stripe signs the exact bytes it sends, so its webhook route gets the raw body (3.1b).
  app.use("/api/webhooks/stripe", express.raw({ type: "application/json", limit: "1mb" }));
  // The fake storage adapter has no bucket, so the API takes the browser's PUT and serves the
  // read itself. Only the fake has this route; the boot refusal keeps it out of production.
  const storage = app.get<StorageAdapter>(STORAGE_ADAPTER);
  if (isFakeStorage(storage)) {
    const fakeKey = (path: string) => decodeURIComponent(path.replace(/^\//, ""));
    app.use(
      "/api/fake-storage",
      express.raw({ type: () => true, limit: "3mb" }),
      (req: express.Request, res: express.Response) => {
        const key = fakeKey(req.path);
        if (req.method === "PUT") {
          const bytes = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
          storage.receive(key, bytes, req.headers["content-type"] ?? "application/octet-stream");
          res.status(200).end();
          return;
        }
        const object = req.method === "GET" ? storage.read(key) : null;
        if (!object) {
          res.status(404).end();
          return;
        }
        res.type(object.contentType).send(object.bytes);
      },
    );
  }
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));
  SwaggerModule.setup("api/docs", app, () => buildSpec(app), {
    jsonDocumentUrl: "api/openapi.json",
  });
  return app;
}

// Paths in the spec are relative to the server URL "/api", so the generated client's
// base URL is "/api" in every environment (PRD 2.6) and operations stay "/notes".
export function buildSpec(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle("API")
    .setVersion("0.1.0")
    .setOpenAPIVersion("3.1.0")
    .addServer("/api")
    .build();
  const doc = cleanupOpenApiDoc(SwaggerModule.createDocument(app, config), { version: "3.1" });
  doc.paths = Object.fromEntries(
    Object.entries(doc.paths).map(([path, item]) => [path.replace(/^\/api(?=\/)/, ""), item]),
  );
  return doc;
}
