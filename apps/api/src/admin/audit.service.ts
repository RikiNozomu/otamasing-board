import { Inject, Injectable } from "@nestjs/common";
import { Cron, CronExpression } from "@nestjs/schedule";
import { AUDIT_DAYS, type AuditAction } from "@board/shared/admin";
import type { User } from "@board/db/client";
import { PrismaService } from "../prisma/prisma.service.js";

/** The audit log: what admins and room owners did. */
@Injectable()
export class AuditService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async record(actor: Pick<User, "username">, action: AuditAction, target: string) {
    await this.prisma.db.auditLog.create({ data: { actor: actor.username, action, target } });
  }

  @Cron(CronExpression.EVERY_DAY_AT_4AM)
  async prune() {
    await this.prisma.db.auditLog.deleteMany({ where: { at: { lt: new Date(Date.now() - AUDIT_DAYS * 86_400_000) } } });
  }
}

/** How a room member reads in the log: `@guest ใน "Japan Cup"`. */
export const inRoom = (username: string, room: string) => `@${username} ใน "${room}"`;
