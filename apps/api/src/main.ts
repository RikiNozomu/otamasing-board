import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { API_PREFIX } from "@board/shared/api";
import { AppModule } from "./app.module.js";
import { loadEnv } from "./env.js";

const env = loadEnv();
const app = await NestFactory.create(AppModule.forRoot(env));
app.setGlobalPrefix(API_PREFIX);
app.enableShutdownHooks();
await app.listen(env.PORT, env.HOST);
