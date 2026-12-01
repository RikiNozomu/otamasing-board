import { type CanActivate, createParamDecorator, type ExecutionContext, ForbiddenException, Inject, Injectable, SetMetadata, UnauthorizedException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { SESSION_COOKIE } from "@board/shared/auth";
import type { User } from "@board/db/client";
import type { Request } from "express";
import { SessionService } from "./session.service.js";

const PUBLIC = "board:public";
const ADMIN = "board:admin";

/** The route answers without a session (sign-in, health…). */
export const Public = () => SetMetadata(PUBLIC, true);
/** The route is for admins only. */
export const AdminOnly = () => SetMetadata(ADMIN, true);

type AuthedRequest = Request & { user?: User };

/** The signed-in user on a route the guard let through. */
export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<AuthedRequest>().user!);

/** Every route needs a signed-in, unsuspended user unless it is @Public(). */
@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(SessionService) private readonly sessions: SessionService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    // Sockets sign in once, in the board gateway's handshake middleware.
    if (ctx.getType() !== "http") return true;
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC, targets)) return true;
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const user = await this.sessions.user(req.cookies?.[SESSION_COOKIE]);
    if (!user) throw new UnauthorizedException("กรุณาเข้าสู่ระบบ");
    if (this.reflector.getAllAndOverride<boolean>(ADMIN, targets) && user.role !== "ADMIN") throw new ForbiddenException("สำหรับผู้ดูแลระบบเท่านั้น");
    req.user = user;
    return true;
  }
}
