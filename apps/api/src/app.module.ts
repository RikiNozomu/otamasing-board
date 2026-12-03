import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { type DynamicModule, Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { ScheduleModule } from "@nestjs/schedule";
import { ServeStaticModule } from "@nestjs/serve-static";
import { AdminController } from "./admin/admin.controller.js";
import { AssetsController } from "./assets/assets.controller.js";
import { AuditService } from "./admin/audit.service.js";
import { AccessGuard } from "./auth/access.js";
import { AdminBootstrap } from "./auth/admin-bootstrap.js";
import { AuthController } from "./auth/auth.controller.js";
import { SessionService } from "./auth/session.service.js";
import { BoardStore } from "./board/board-store.js";
import { BoardGateway } from "./board/board.gateway.js";
import { ENV, type Env } from "./env.js";
import { HealthController } from "./health/health.controller.js";
import { MeController } from "./me/me.controller.js";
import { InvitesController, RoomsController } from "./rooms/rooms.controller.js";
import { RoomsService } from "./rooms/rooms.service.js";
import { PrismaModule } from "./prisma/prisma.service.js";
import { RedisModule } from "./redis/redis.service.js";

const DEFAULT_WEB_DIST = fileURLToPath(new URL("../../web/dist", import.meta.url));

@Module({})
export class AppModule {
  /** The whole app. Tests pass their own `env`; `main.ts` passes the checked process environment. */
  static forRoot(env: Env): DynamicModule {
    const webDist = env.WEB_DIST ?? DEFAULT_WEB_DIST;
    return {
      module: AppModule,
      global: true,
      imports: [
        PrismaModule,
        RedisModule,
        ScheduleModule.forRoot(),
        // The web app from the same origin, so cookies and socket.io need no CORS. Skipped when not built.
        ...(existsSync(webDist) ? [ServeStaticModule.forRoot({ rootPath: webDist, exclude: ["/api/{*path}", "/socket.io/{*path}"] })] : []),
      ],
      controllers: [HealthController, AuthController, MeController, RoomsController, InvitesController, AdminController, AssetsController],
      providers: [{ provide: ENV, useValue: env }, SessionService, RoomsService, BoardStore, BoardGateway, AuditService, AdminBootstrap, { provide: APP_GUARD, useClass: AccessGuard }],
      exports: [ENV, SessionService, RoomsService],
    };
  }
}
