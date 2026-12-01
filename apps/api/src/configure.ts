import type { NestExpressApplication } from "@nestjs/platform-express";
import { API_PREFIX } from "@board/shared/api";
import { AVATAR_MAX_BYTES } from "@board/shared/auth";
import cookieParser from "cookie-parser";

/** Settings shared by main.ts and the tests, so both run the same app. */
export function configureApp(app: NestExpressApplication) {
  app.setGlobalPrefix(API_PREFIX);
  app.use(cookieParser());
  // Profile pictures arrive as raw WebP bodies.
  app.useBodyParser("raw", { type: "image/webp", limit: AVATAR_MAX_BYTES + 1024 });
  return app;
}
