import { Global, Inject, Injectable, Module, type OnModuleDestroy } from "@nestjs/common";
import { Redis } from "ioredis";
import { ENV, type Env } from "../env.js";

/** The api's Redis connection, where live boards are kept between flushes to Postgres. */
@Injectable()
export class RedisService implements OnModuleDestroy {
  readonly client: Redis;

  constructor(@Inject(ENV) env: Env) {
    // Railway's private Redis host can be IPv6 only; family 0 tries both.
    this.client = new Redis(env.REDIS_URL, { family: 0, maxRetriesPerRequest: 3 });
  }

  async onModuleDestroy() {
    await this.client.quit();
  }
}

@Global()
@Module({ providers: [RedisService], exports: [RedisService] })
export class RedisModule {}
