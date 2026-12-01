import { Controller, Get, Inject, Logger, ServiceUnavailableException } from "@nestjs/common";
import type { Health } from "@board/shared/api";
import { Public } from "../auth/access.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { RedisService } from "../redis/redis.service.js";

@Controller("health")
export class HealthController {
  private readonly logger = new Logger("Health");

  constructor(
    // Explicit tokens: vitest's esbuild emits no decorator metadata, so implicit injection breaks in tests.
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(RedisService) private readonly redis: RedisService,
  ) {}

  /** Railway's health check: the app is up and can reach Postgres and Redis. */
  @Public()
  @Get()
  async health(): Promise<Health> {
    await this.check("Postgres", () => this.prisma.db.$queryRaw`SELECT 1`);
    await this.check("Redis", () => this.redis.client.ping());
    return { status: "ok", postgres: "ok", redis: "ok" };
  }

  private async check(name: string, probe: () => Promise<unknown>) {
    try {
      await probe();
    } catch (error) {
      this.logger.error(`${name} unreachable: ${error instanceof Error ? error.message : String(error)}`);
      throw new ServiceUnavailableException(`ต่อ ${name} ไม่ได้`);
    }
  }
}
