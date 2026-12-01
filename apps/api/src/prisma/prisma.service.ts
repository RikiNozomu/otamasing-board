import { Global, Inject, Injectable, Module, type OnModuleDestroy } from "@nestjs/common";
import { createPrismaClient } from "@board/db";
import type { PrismaClient } from "@board/db/client";
import { ENV, type Env } from "../env.js";

/** The api's one Prisma client. Inject it and use `prisma.db`. */
@Injectable()
export class PrismaService implements OnModuleDestroy {
  readonly db: PrismaClient;

  constructor(@Inject(ENV) env: Env) {
    this.db = createPrismaClient(env.DATABASE_URL);
  }

  async onModuleDestroy() {
    await this.db.$disconnect();
  }
}

@Global()
@Module({ providers: [PrismaService], exports: [PrismaService] })
export class PrismaModule {}
