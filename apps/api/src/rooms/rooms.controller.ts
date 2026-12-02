import { randomBytes } from "node:crypto";
import { BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, HttpCode, Inject, NotFoundException, Param, Patch, Post, Put } from "@nestjs/common";
import type { User } from "@board/db/client";
import { colorBody, createRoomBody, defaultColor, inviteBody, type RoomDetail, type RoomSummary, updateRoomBody } from "@board/shared/rooms";
import { CurrentUser } from "../auth/access.js";
import { toPerson } from "../auth/person.js";
import { parseBody } from "../common/zod.js";
import { BoardGateway } from "../board/board.gateway.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { AuditService, inRoom } from "../admin/audit.service.js";
import { RoomsService } from "./rooms.service.js";

const PERSON = { select: { id: true, username: true, displayName: true, avatarAt: true } } as const;

@Controller("rooms")
export class RoomsController {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(RoomsService) private readonly rooms: RoomsService,
    @Inject(BoardGateway) private readonly board: BoardGateway,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /** The rooms this user owns or was invited to, latest activity first. */
  @Get()
  async list(@CurrentUser() user: User): Promise<RoomSummary[]> {
    const rooms = await this.prisma.db.room.findMany({
      where: { members: { some: { userId: user.id, banned: false } } },
      orderBy: { activityAt: "desc" },
      include: { owner: PERSON, _count: { select: { members: { where: { banned: false } } } } },
    });
    return rooms.map((r) => ({
      id: r.id,
      name: r.name,
      owner: toPerson(r.owner),
      isOwner: r.ownerId === user.id,
      memberCount: r._count.members,
      activityAt: r.activityAt.toISOString(),
    }));
  }

  @Post()
  async create(@CurrentUser() user: User, @Body() body: unknown): Promise<RoomDetail> {
    const { name } = parseBody(createRoomBody, body);
    const room = await this.prisma.db.room.create({ data: { name, ownerId: user.id, members: { create: { userId: user.id } } } });
    return this.detail(room.id, user);
  }

  @Get(":id")
  async get(@CurrentUser() user: User, @Param("id") id: string): Promise<RoomDetail> {
    return this.detail(id, user);
  }

  @Patch(":id")
  async update(@CurrentUser() user: User, @Param("id") id: string, @Body() body: unknown): Promise<RoomDetail> {
    await this.rooms.ownerAccess(id, user);
    const data = parseBody(updateRoomBody, body);
    await this.prisma.db.room.update({ where: { id }, data });
    if (data.membersCanEdit !== undefined || data.frameEveryone !== undefined) await this.board.refreshAccess(id);
    if (data.cursorFadeSec !== undefined) await this.board.presentSettings(id, data.cursorFadeSec);
    return this.detail(id, user);
  }

  @Delete(":id")
  @HttpCode(204)
  async remove(@CurrentUser() user: User, @Param("id") id: string) {
    const { room } = await this.rooms.ownerAccess(id, user);
    await this.prisma.db.room.delete({ where: { id } });
    await this.board.kick(id, "deleted");
    await this.audit.record(user, "room.delete", `"${room.name}"`);
  }

  /** Add someone by username. A banned user must be unbanned first. */
  @Post(":id/members")
  async invite(@CurrentUser() user: User, @Param("id") id: string, @Body() body: unknown): Promise<RoomDetail> {
    const { room } = await this.rooms.ownerAccess(id, user);
    const { username } = parseBody(inviteBody, body);
    const invitee = await this.prisma.db.user.findUnique({ where: { username } });
    if (!invitee) throw new NotFoundException("ไม่พบผู้ใช้ชื่อนี้");
    const existing = await this.prisma.db.roomMember.findUnique({ where: { roomId_userId: { roomId: id, userId: invitee.id } } });
    if (existing?.banned) throw new ConflictException("ผู้ใช้นี้ถูกแบนจากห้อง ปลดแบนก่อนจึงจะเชิญได้");
    if (!existing) {
      await this.prisma.db.roomMember.create({ data: { roomId: id, userId: invitee.id } });
      await this.audit.record(user, "member.invite", inRoom(invitee.username, room.name));
    }
    return this.detail(id, user);
  }

  /** A member's cursor and laser colour: everyone picks their own, the owner anyone's. */
  @Put(":id/members/:userId/color")
  async color(@CurrentUser() user: User, @Param("id") id: string, @Param("userId") userId: string, @Body() body: unknown): Promise<RoomDetail> {
    const { isOwner } = await this.rooms.access(id, user);
    if (userId !== user.id && !isOwner) throw new ForbiddenException("เปลี่ยนสีได้เฉพาะของตัวเอง");
    const { color } = parseBody(colorBody, body);
    const { count } = await this.prisma.db.roomMember.updateMany({ where: { roomId: id, userId, banned: false }, data: { color } });
    if (!count) throw new NotFoundException("ไม่พบสมาชิกนี้");
    await this.board.setColor(id, userId, color);
    return this.detail(id, user);
  }

  /** Ban a member: they leave the room and can't come back by link or invite until unbanned. */
  @Post(":id/bans/:userId")
  async ban(@CurrentUser() user: User, @Param("id") id: string, @Param("userId") userId: string): Promise<RoomDetail> {
    const { room } = await this.rooms.ownerAccess(id, user);
    if (userId === user.id) throw new BadRequestException("แบนตัวเองไม่ได้");
    const target = await this.prisma.db.user.findUnique({ where: { id: userId } });
    if (!target) throw new NotFoundException("ไม่พบผู้ใช้นี้");
    await this.prisma.db.roomMember.upsert({
      where: { roomId_userId: { roomId: id, userId } },
      create: { roomId: id, userId, banned: true },
      update: { banned: true },
    });
    await this.board.kick(id, "banned", userId);
    await this.audit.record(user, "member.ban", inRoom(target.username, room.name));
    return this.detail(id, user);
  }

  /** Lift a ban. The user is not a member again until invited. */
  @Delete(":id/bans/:userId")
  async unban(@CurrentUser() user: User, @Param("id") id: string, @Param("userId") userId: string): Promise<RoomDetail> {
    const { room } = await this.rooms.ownerAccess(id, user);
    const lifted = await this.prisma.db.roomMember.findFirst({ where: { roomId: id, userId, banned: true }, include: { user: true } });
    if (lifted) {
      await this.prisma.db.roomMember.delete({ where: { roomId_userId: { roomId: id, userId } } });
      await this.audit.record(user, "member.unban", inRoom(lifted.user.username, room.name));
    }
    return this.detail(id, user);
  }

  /** Turn the invite link on, or replace it (the old link stops working). */
  @Post(":id/invite-link")
  async newLink(@CurrentUser() user: User, @Param("id") id: string): Promise<RoomDetail> {
    await this.rooms.ownerAccess(id, user);
    await this.prisma.db.room.update({ where: { id }, data: { inviteToken: randomBytes(18).toString("base64url") } });
    return this.detail(id, user);
  }

  @Delete(":id/invite-link")
  async removeLink(@CurrentUser() user: User, @Param("id") id: string): Promise<RoomDetail> {
    await this.rooms.ownerAccess(id, user);
    await this.prisma.db.room.update({ where: { id }, data: { inviteToken: null } });
    return this.detail(id, user);
  }

  /** Turn the presentation on, or replace its link (viewers of the old link are sent out). */
  @Post(":id/present-link")
  async newPresentLink(@CurrentUser() user: User, @Param("id") id: string): Promise<RoomDetail> {
    await this.rooms.ownerAccess(id, user);
    await this.prisma.db.room.update({ where: { id }, data: { presentToken: randomBytes(18).toString("base64url") } });
    await this.board.closePresentation(id);
    return this.detail(id, user);
  }

  /** Turn the presentation off. */
  @Delete(":id/present-link")
  async removePresentLink(@CurrentUser() user: User, @Param("id") id: string): Promise<RoomDetail> {
    await this.rooms.ownerAccess(id, user);
    await this.prisma.db.room.update({ where: { id }, data: { presentToken: null } });
    await this.board.closePresentation(id);
    return this.detail(id, user);
  }

  private async detail(id: string, user: User): Promise<RoomDetail> {
    const { isOwner, canEdit } = await this.rooms.access(id, user);
    const room = await this.prisma.db.room.findUniqueOrThrow({
      where: { id },
      include: { owner: PERSON, members: { include: { user: PERSON }, orderBy: { joinedAt: "asc" } } },
    });
    const members = room.members.filter((m) => !m.banned).map((m) => ({ ...toPerson(m.user), color: m.color ?? defaultColor(m.userId) }));
    return {
      id: room.id,
      name: room.name,
      owner: toPerson(room.owner),
      isOwner,
      memberCount: members.length,
      activityAt: room.activityAt.toISOString(),
      membersCanEdit: room.membersCanEdit,
      canEdit,
      members,
      banned: isOwner ? room.members.filter((m) => m.banned).map((m) => toPerson(m.user)) : null,
      inviteToken: isOwner ? room.inviteToken : null,
      presentToken: isOwner ? room.presentToken : null,
      cursorFadeSec: room.cursorFadeSec,
      frameEveryone: room.frameEveryone,
    };
  }
}

/** Joining by invite link. */
@Controller("invites")
export class InvitesController {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  @Post(":token")
  @HttpCode(200)
  async join(@CurrentUser() user: User, @Param("token") token: string): Promise<{ roomId: string }> {
    const room = await this.prisma.db.room.findUnique({ where: { inviteToken: token } });
    if (!room) throw new NotFoundException("ลิงก์เชิญนี้ใช้ไม่ได้แล้ว");
    const existing = await this.prisma.db.roomMember.findUnique({ where: { roomId_userId: { roomId: room.id, userId: user.id } } });
    if (existing?.banned) throw new NotFoundException("ลิงก์เชิญนี้ใช้ไม่ได้แล้ว");
    if (!existing) await this.prisma.db.roomMember.create({ data: { roomId: room.id, userId: user.id } });
    return { roomId: room.id };
  }
}
