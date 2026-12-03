import type { NestExpressApplication } from "@nestjs/platform-express";
import { API_PREFIX } from "@board/shared/api";
import { ASSET_MAX_BYTES, ASSET_TYPES } from "@board/shared/board";
import cookieParser from "cookie-parser";

/** Settings shared by main.ts and the tests, so both run the same app. */
export function configureApp(app: NestExpressApplication) {
  app.setGlobalPrefix(API_PREFIX);
  app.use(cookieParser());
  // Profile pictures and board pictures arrive as raw image bodies; each route checks its own size.
  app.useBodyParser("raw", { type: Object.keys(ASSET_TYPES), limit: ASSET_MAX_BYTES + 1024 });
  return app;
}
