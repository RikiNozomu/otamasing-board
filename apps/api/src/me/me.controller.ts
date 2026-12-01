import { Body, Controller, Delete, Get, Header, HttpCode, Inject, NotFoundException, Param, Patch, Put, Req, StreamableFile, UnauthorizedException, UnsupportedMediaTypeException } from "@nestjs/common";
import { AVATAR_MAX_BYTES, passwordBody, profileBody, SESSION_COOKIE, type Me } from "@board/shared/auth";
import type { Request } from "express";
import { hashToken } from "../auth/tokens.js";
import type { User } from "@board/db/client";
import { CurrentUser, Public } from "../auth/access.js";
import { toMe } from "../auth/me.js";
import { hashPassword, verifyPassword } from "../auth/password.js";
import { parseBody } from "../common/zod.js";
import { PrismaService } from "../prisma/prisma.service.js";

// "RIFF....WEBP": the first 12 bytes of every WebP file.
const isWebp = (b: Buffer) => b.length > 12 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP";

@Controller()
export class MeController {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  @Get("me")
  me(@CurrentUser() user: User): Me {
    return toMe(user);
  }

  @Patch("me")
  async profile(@CurrentUser() user: User, @Body() body: unknown): Promise<Me> {
    const { displayName } = parseBody(profileBody, body);
    return toMe(await this.prisma.db.user.update({ where: { id: user.id }, data: { displayName } }));
  }

  /** Change the password. Every other session of this user is signed out. */
  @Put("me/password")
  @HttpCode(204)
  async password(@CurrentUser() user: User, @Body() body: unknown, @Req() req: Request) {
    const { current, next } = parseBody(passwordBody, body);
    if (!(await verifyPassword(user.passwordHash, current))) throw new UnauthorizedException("รหัสผ่านปัจจุบันไม่ถูกต้อง");
    const thisSession = hashToken(req.cookies[SESSION_COOKIE]);
    await this.prisma.db.$transaction([
      this.prisma.db.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(next) } }),
      this.prisma.db.session.deleteMany({ where: { userId: user.id, id: { not: thisSession } } }),
    ]);
  }

  /** The profile picture as a WebP body (the browser crops and shrinks it first). */
  @Put("me/avatar")
  async avatar(@CurrentUser() user: User, @Body() body: unknown): Promise<Me> {
    if (!Buffer.isBuffer(body) || !isWebp(body)) throw new UnsupportedMediaTypeException("รูปต้องเป็นไฟล์ WebP");
    if (body.length > AVATAR_MAX_BYTES) throw new UnsupportedMediaTypeException("รูปใหญ่เกินไป");
    return toMe(await this.prisma.db.user.update({ where: { id: user.id }, data: { avatar: Uint8Array.from(body), avatarAt: new Date() } }));
  }

  @Delete("me/avatar")
  async removeAvatar(@CurrentUser() user: User): Promise<Me> {
    return toMe(await this.prisma.db.user.update({ where: { id: user.id }, data: { avatar: null, avatarAt: null } }));
  }

  /** Public: the presentation page shows cursors without a session. The URL carries a version, so cache for good. */
  @Public()
  @Get("users/:id/avatar")
  @Header("Cache-Control", "public, max-age=31536000, immutable")
  async avatarOf(@Param("id") id: string) {
    const user = await this.prisma.db.user.findUnique({ where: { id }, select: { avatar: true } });
    if (!user?.avatar) throw new NotFoundException("ไม่มีรูป");
    return new StreamableFile(Buffer.from(user.avatar), { type: "image/webp" });
  }
}
