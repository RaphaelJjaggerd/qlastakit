import { Logger } from "@nestjs/common";
import { createApp } from "./app";
import { loadEnv } from "./env";

const env = loadEnv();
const app = await createApp({ env });
// Lets Nest run shutdown hooks (the job worker stops cleanly) on SIGTERM/SIGINT.
app.enableShutdownHooks();
await app.listen(env.API_PORT);
new Logger("bootstrap").log(`api listening on http://localhost:${env.API_PORT}`);
