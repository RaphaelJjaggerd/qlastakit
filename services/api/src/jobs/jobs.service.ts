// Background jobs on pg-boss (PRD 2.2, 2.4). The worker runs inside the API process.
//
// The job pattern every later job follows:
//  1. A job is a named queue plus a handler: `jobs.register(name, handler)` at module init,
//     `jobs.send(name, data)` to enqueue.
//  2. Retries: a handler that throws is retried (default 3 retries, 5 s, exponential
//     backoff). `register(..., { retryLimit, retryDelay })` overrides this per job. The
//     options in code win on every registration: they are written to the queue row each
//     time, so changing them takes effect in databases where the queue already exists.
//  3. Idempotency: the handler gets the job id as `idempotencyKey`. A retry is the same job
//     with the same id, so an effect that dedupes on that key (Resend's `Idempotency-Key`
//     header, the console adapter's file name) happens once even if the job runs twice.
//     There is no sent-effects table: the key goes to whoever performs the effect.
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from "@nestjs/common";
import { PgBoss, type SendOptions } from "pg-boss";
import type { Env } from "../env";

export const ENV = Symbol("ENV");

export type JobContext = {
  // The job id; pass it on as the idempotency key of any external effect.
  idempotencyKey: string;
};

export type JobHandler<Data> = (data: Data, ctx: JobContext) => Promise<void>;

export type JobOptions = {
  retryLimit?: number;
  // Seconds before the first retry; doubles each time (backoff is on).
  retryDelay?: number;
};

const DEFAULT_OPTIONS: Required<JobOptions> = { retryLimit: 3, retryDelay: 5 };

type Registered = { handler: JobHandler<never>; options: Required<JobOptions> };

@Injectable()
export class JobsService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger("jobs");
  private readonly boss: PgBoss;
  private readonly registered = new Map<string, Registered>();
  private readonly working = new Set<string>();
  private started = false;

  constructor(@Inject(ENV) env: Pick<Env, "DATABASE_URL">) {
    this.boss = new PgBoss(env.DATABASE_URL);
    this.boss.on("error", (err) => this.log.error(err));
  }

  // Declares a job. Call before `start()` (module init); a job registered later starts
  // working at once.
  async register<Data extends object>(
    name: string,
    handler: JobHandler<Data>,
    options: JobOptions = {},
  ): Promise<void> {
    this.registered.set(name, {
      handler: handler as JobHandler<never>,
      options: { ...DEFAULT_OPTIONS, ...options },
    });
    if (this.started) await this.work(name);
  }

  // Nest calls this on listen(); the spec export never initialises, so it needs no database.
  onApplicationBootstrap(): Promise<void> {
    return this.start();
  }

  async start(): Promise<void> {
    if (this.started) return;
    await this.boss.start();
    this.started = true;
    // Skip names that already have a worker (a register() that landed after the flag).
    for (const name of [...this.registered.keys()]) {
      if (!this.working.has(name)) await this.work(name);
    }
  }

  // Enqueues a job and returns its id (also the idempotency key its handler sees).
  async send(name: string, data: object, options: SendOptions = {}): Promise<string> {
    const id = await this.boss.send(name, data, options);
    if (id) return id;
    // A caller-chosen id that already exists queues nothing: the earlier job stands. This
    // assumes that is the only reason for null; a singletonKey or throttle that drops the
    // send would also land here (no caller passes those with an id today).
    if (options.id) return options.id;
    throw new Error(`Job "${name}" was not queued`);
  }

  async onApplicationShutdown(): Promise<void> {
    if (!this.started) return;
    this.started = false;
    this.working.clear();
    await this.boss.stop({ graceful: true, timeout: 5000 });
  }

  private async work(name: string): Promise<void> {
    this.working.add(name);
    const { handler, options } = this.registered.get(name)!;
    // createQueue keeps an existing queue's row, so the options would only apply the first
    // time; updateQueue makes the code's options win on every registration.
    const queueOptions = { ...options, retryBackoff: true };
    await this.boss.createQueue(name, queueOptions);
    await this.boss.updateQueue(name, queueOptions);
    // One job at a time per fetch: pg-boss retries and fails jobs one by one.
    await this.boss.work<object>(
      name,
      { batchSize: 1, pollingIntervalSeconds: 0.5 },
      async ([job]) => {
        if (!job) return;
        // A throw here is what makes pg-boss retry the job with the same id.
        await handler(job.data as never, { idempotencyKey: job.id });
      },
    );
  }
}
