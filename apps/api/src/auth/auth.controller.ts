import { Body, ConflictException, Controller, HttpCode, Inject, Post, Req, Res, UnauthorizedException } from "@nestjs/common";
import { loginBody, registerBody, SESSION_COOKIE, type Me } from "@board/shared/auth";
import type { Request, Response } from "express";
import { parseBody } from "../common/zod.js";
import { ENV, type Env } from "../env.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { Public } from "./access.js";
import { toMe } from "./me.js";
import { dummyVerify, hashPassword, verifyPassword } from "./password.js";
import { SessionService } from "./session.service.js";

@Controller("auth")
export class AuthController {
  constructor(
    @Inject(ENV) private readonly env: Env,
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(SessionService) private readonly sessions: SessionService,
  ) {}

  /** Anyone can sign up; they are signed in straight away. */
  @Public()
  @Post("register")
  async register(@Body() body: unknown, @Res({ passthrough: true }) res: Response): Promise<Me> {
    const data = parseBody(registerBody, body);
    if (await this.prisma.db.user.findUnique({ where: { username: data.username } })) throw new ConflictException("ชื่อผู้ใช้นี้มีคนใช้แล้ว");
    const user = await this.prisma.db.user.create({
      data: { username: data.username, displayName: data.displayName, passwordHash: await hashPassword(data.password) },
    });
    await this.signIn(res, user.id);
    return toMe(user);
  }

  @Public()
  @Post("login")
  @HttpCode(200)
  async login(@Body() body: unknown, @Res({ passthrough: true }) res: Response): Promise<Me> {
    const data = parseBody(loginBody, body);
    const user = await this.prisma.db.user.findUnique({ where: { username: data.username } });
    const ok = user ? await verifyPassword(user.passwordHash, data.password) : await dummyVerify(data.password);
    if (!user || !ok) throw new UnauthorizedException("ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง");
    if (user.suspended) throw new UnauthorizedException("บัญชีนี้ถูกระงับ");
    await this.signIn(res, user.id);
    return toMe(user);
  }

  @Public()
  @Post("logout")
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.sessions.destroy(req.cookies?.[SESSION_COOKIE]);
    res.clearCookie(SESSION_COOKIE, { path: "/" });
  }

  private async signIn(res: Response, userId: string) {
    const { token, expiresAt } = await this.sessions.create(userId);
    res.cookie(SESSION_COOKIE, token, { httpOnly: true, secure: this.env.COOKIE_SECURE, sameSite: "lax", path: "/", expires: expiresAt });
  }
}
