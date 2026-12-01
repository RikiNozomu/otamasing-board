import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { AppModule } from "./app.module.js";
import { configureApp } from "./configure.js";
import { loadEnv } from "./env.js";

const env = loadEnv();
const app = configureApp(await NestFactory.create<NestExpressApplication>(AppModule.forRoot(env)));
app.enableShutdownHooks();
await app.listen(env.PORT, env.HOST);
