import { BadRequestException } from "@nestjs/common";
import type { z } from "zod";

/** Check a request body against a shared schema; the first problem becomes the 400's message. */
export function parseBody<T extends z.ZodType>(schema: T, body: unknown): z.infer<T> {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new BadRequestException(parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง");
  return parsed.data;
}
