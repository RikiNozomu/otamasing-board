import { Inject, Injectable, Logger, type OnApplicationBootstrap } from "@nestjs/common";
import { ENV, type Env } from "../env.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { hashPassword, verifyPassword } from "./password.js";

/**
 * The built-in admin comes from ADMIN_PASSWORD (Railway Variables, never chat or git). On every start the
 * account `admin` is created or made an unsuspended admin again; a changed password replaces the old one
 * and signs out its sessions.
 */
@Injectable()
export class AdminBootstrap implements OnApplicationBootstrap {
  private readonly logger = new Logger("AdminBootstrap");

  constructor(
    @Inject(ENV) private readonly env: Env,
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {}

  async onApplicationBootstrap() {
    const password = this.env.ADMIN_PASSWORD;
    if (!password) return;
    const db = this.prisma.db;
    const existing = await db.user.findUnique({ where: { username: "admin" } });
    if (!existing) {
      await db.user.create({ data: { username: "admin", displayName: "Admin", role: "ADMIN", passwordHash: await hashPassword(password) } });
      this.logger.log("Created the admin account");
      return;
    }
    const same = await verifyPassword(existing.passwordHash, password);
    await db.user.update({
      where: { id: existing.id },
      data: { role: "ADMIN", suspended: false, ...(same ? {} : { passwordHash: await hashPassword(password) }) },
    });
    if (!same) {
      await db.session.deleteMany({ where: { userId: existing.id } });
      this.logger.log("Changed the admin password and signed out its sessions");
    }
  }
}
