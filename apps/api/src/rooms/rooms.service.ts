import { ForbiddenException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import type { Room, User } from "@board/db/client";
import { defaultColor } from "@board/shared/rooms";
import { PrismaService } from "../prisma/prisma.service.js";

/** `canFrame`: may move, resize or remove the presentation frame. `color`: this user's cursor and laser colour here. */
export type RoomAccess = { room: Room; isOwner: boolean; canEdit: boolean; canFrame: boolean; color: string };

@Injectable()
export class RoomsService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /**
   * The room if this user may enter it. Rooms they are not in (or are banned from) answer 404, the same as
   * rooms that don't exist, so room ids can't be probed.
   */
  async access(roomId: string, user: User): Promise<RoomAccess> {
    const room = await this.prisma.db.room.findUnique({
      where: { id: roomId },
      include: { members: { where: { userId: user.id } } },
    });
    const member = room?.members[0];
    if (!room || !member || member.banned) throw new NotFoundException("ไม่พบห้องนี้ หรือคุณไม่ได้อยู่ในห้องนี้");
    const isOwner = room.ownerId === user.id;
    const canEdit = isOwner || room.membersCanEdit;
    return { room, isOwner, canEdit, canFrame: isOwner || (canEdit && room.frameEveryone), color: member.color ?? defaultColor(user.id) };
  }

  /** Like access(), but only for the owner. */
  async ownerAccess(roomId: string, user: User): Promise<RoomAccess> {
    const access = await this.access(roomId, user);
    if (!access.isOwner) throw new ForbiddenException("เฉพาะเจ้าของห้องเท่านั้น");
    return access;
  }
}
