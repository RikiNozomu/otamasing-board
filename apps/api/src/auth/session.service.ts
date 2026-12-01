import { Inject, Injectable } from "@nestjs/common";
import { SESSION_DAYS } from "@board/shared/auth";
import type { User } from "@board/db/client";
import { PrismaService } from "../prisma/prisma.service.js";
import { hashToken, newToken } from "./tokens.js";

@Injectable()
export class SessionService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /** Start a session; returns the token for the cookie and when it expires. */
  async create(userId: string) {
    const token = newToken();
    const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
    await this.prisma.db.session.create({ data: { id: hashToken(token), userId, expiresAt } });
    return { token, expiresAt };
  }

  /** The user behind a cookie's token, or null when it is unknown, expired or the user is suspended. */
  async user(token: string | undefined): Promise<User | null> {
    if (!token) return null;
    const session = await this.prisma.db.session.findUnique({ where: { id: hashToken(token) }, include: { user: true } });
    if (!session) return null;
    if (session.expiresAt <= new Date() || session.user.suspended) {
      await this.prisma.db.session.deleteMany({ where: { id: session.id } });
      return null;
    }
    return session.user;
  }

  async destroy(token: string | undefined) {
    if (token) await this.prisma.db.session.deleteMany({ where: { id: hashToken(token) } });
  }
}
