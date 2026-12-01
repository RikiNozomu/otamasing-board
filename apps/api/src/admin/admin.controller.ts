import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Inject, NotFoundException, Param, Post } from "@nestjs/common";
import { type AdminRoom, type AdminStatus, type AdminUser, type AuditEntry, resetPasswordBody, suspendBody } from "@board/shared/admin";
import type { User } from "@board/db/client";
import { AdminOnly, CurrentUser } from "../auth/access.js";
import { hashPassword } from "../auth/password.js";
import { toPerson } from "../auth/person.js";
import { BoardStore, FLUSH_EVERY_MS } from "../board/board-store.js";
import { BoardGateway } from "../board/board.gateway.js";
import { parseBody } from "../common/zod.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { RedisService } from "../redis/redis.service.js";
import { AuditService } from "./audit.service.js";

const PERSON = { select: { id: true, username: true, displayName: true, avatarAt: true } } as const;

/** /admin: every user and room, Redis and the flush round, and the audit log. */
@AdminOnly()
@Controller("admin")
export class AdminController {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(RedisService) private readonly redis: RedisService,
    @Inject(BoardStore) private readonly boards: BoardStore,
    @Inject(BoardGateway) private readonly board: BoardGateway,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  @Get("users")
  async users(): Promise<AdminUser[]> {
    const users = await this.prisma.db.user.findMany({ orderBy: { createdAt: "desc" }, include: { _count: { select: { ownedRooms: true } } } });
    return users.map((u) => ({ ...toPerson(u), role: u.role, suspended: u.suspended, createdAt: u.createdAt.toISOString(), rooms: u._count.ownedRooms }));
  }

  /** Set a new password for someone who forgot theirs; their other sessions end. */
  @Post("users/:id/password")
  @HttpCode(204)
  async resetPassword(@CurrentUser() admin: User, @Param("id") id: string, @Body() body: unknown) {
    const { password } = parseBody(resetPasswordBody, body);
    const user = await this.user(id);
    await this.prisma.db.$transaction([
      this.prisma.db.user.update({ where: { id }, data: { passwordHash: await hashPassword(password) } }),
      this.prisma.db.session.deleteMany({ where: { userId: id } }),
    ]);
    await this.audit.record(admin, "user.password", `@${user.username}`);
  }

  /** Suspend (signed out everywhere, can't sign in) or lift it. */
  @Post("users/:id/suspend")
  @HttpCode(204)
  async suspend(@CurrentUser() admin: User, @Param("id") id: string, @Body() body: unknown) {
    const { suspended } = parseBody(suspendBody, body);
    if (id === admin.id) throw new BadRequestException("ระงับบัญชีตัวเองไม่ได้");
    const user = await this.user(id);
    await this.prisma.db.user.update({ where: { id }, data: { suspended } });
    if (suspended) {
      await this.prisma.db.session.deleteMany({ where: { userId: id } });
      await this.board.kickUser(id);
    }
    await this.audit.record(admin, suspended ? "user.suspend" : "user.unsuspend", `@${user.username}`);
  }

  @Get("rooms")
  async rooms(): Promise<AdminRoom[]> {
    const [rooms, online, status] = await Promise.all([
      this.prisma.db.room.findMany({
        orderBy: { activityAt: "desc" },
        include: { owner: PERSON, board: { select: { updatedAt: true } }, _count: { select: { members: { where: { banned: false } } } } },
      }),
      this.board.online(),
      this.boards.status(),
    ]);
    return rooms.map((r) => ({
      id: r.id,
      name: r.name,
      owner: toPerson(r.owner),
      memberCount: r._count.members,
      activityAt: r.activityAt.toISOString(),
      online: online.get(r.id) ?? 0,
      flushedAt: r.board?.updatedAt.toISOString() ?? null,
      unsaved: status.unsaved.has(r.id),
    }));
  }

  @Delete("rooms/:id")
  @HttpCode(204)
  async removeRoom(@CurrentUser() admin: User, @Param("id") id: string) {
    const room = await this.prisma.db.room.findUnique({ where: { id } });
    if (!room) throw new NotFoundException("ไม่พบห้องนี้");
    await this.prisma.db.room.delete({ where: { id } });
    await this.board.kick(id, "deleted");
    await this.audit.record(admin, "room.delete", `"${room.name}"`);
  }

  @Get("status")
  async status(): Promise<AdminStatus> {
    const base = { lastFlushAt: this.boards.lastFlushAt?.toISOString() ?? null, flushEveryMin: FLUSH_EVERY_MS / 60_000 };
    try {
      await this.redis.client.ping();
      const { liveBoards, unsaved } = await this.boards.status();
      return { ...base, redis: true, liveBoards, unsaved: unsaved.size };
    } catch {
      return { ...base, redis: false, liveBoards: 0, unsaved: 0 };
    }
  }

  /** The latest 200 entries, newest first. */
  @Get("audit")
  async auditLog(): Promise<AuditEntry[]> {
    const rows = await this.prisma.db.auditLog.findMany({ orderBy: { at: "desc" }, take: 200 });
    return rows.map((r) => ({ id: r.id, at: r.at.toISOString(), actor: r.actor, action: r.action as AuditEntry["action"], target: r.target }));
  }

  private async user(id: string) {
    const user = await this.prisma.db.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException("ไม่พบผู้ใช้นี้");
    return user;
  }
}
