import { Inject, Logger } from "@nestjs/common";
import {
  ConnectedSocket,
  MessageBody,
  type OnGatewayDisconnect,
  type OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from "@nestjs/websockets";
import type { Server, Socket } from "socket.io";
import type { User } from "@board/db/client";
import { SESSION_COOKIE } from "@board/shared/auth";
import {
  type BoardRecord,
  boardDiff,
  boardUserId,
  type ClientEvents,
  type JoinReply,
  presenceRecord,
  SCREEN_ID,
  type ServerEvents,
  type WatchReply,
} from "@board/shared/board";
import { SessionService } from "../auth/session.service.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { RoomsService } from "../rooms/rooms.service.js";
import { BoardStore } from "./board-store.js";

/** A presentation viewer has no user: it only watches. */
type SocketData = { user?: User; roomId?: string; canEdit?: boolean; canFrame?: boolean; color?: string; presence?: BoardRecord };
type BoardSocket = Socket<ClientEvents, ServerEvents, Record<string, never>, SocketData>;
type BoardServer = Server<ClientEvents, ServerEvents, Record<string, never>, SocketData>;

/** The value of one cookie from a Cookie header. */
export function readCookie(header: string | undefined, name: string): string | undefined {
  for (const part of header?.split(";") ?? []) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return undefined;
}

/**
 * The live board. A socket signs in with the session cookie, joins one room, then sends its edits and its
 * presence. Edits are checked (view-only, record types), stored in Redis and echoed to the whole room in the
 * order they were stored, so every client ends on the same board.
 */
@WebSocketGateway({ maxHttpBufferSize: 5_000_000 })
export class BoardGateway implements OnGatewayInit, OnGatewayDisconnect {
  private readonly log = new Logger(BoardGateway.name);
  @WebSocketServer() io!: BoardServer;

  constructor(
    @Inject(SessionService) private readonly sessions: SessionService,
    @Inject(RoomsService) private readonly rooms: RoomsService,
    @Inject(BoardStore) private readonly boards: BoardStore,
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {}

  afterInit(io: BoardServer) {
    io.use((socket, next) => {
      if ((socket.handshake.auth as { present?: unknown }).present === true) return next(); // a presentation viewer
      this.sessions
        .user(readCookie(socket.handshake.headers.cookie, SESSION_COOKIE))
        .then((user) => {
          if (!user) return next(new Error("login"));
          socket.data.user = user;
          next();
        })
        .catch((e: unknown) => next(e as Error));
    });
  }

  @SubscribeMessage("join")
  async join(@ConnectedSocket() socket: BoardSocket, @MessageBody() roomId: unknown): Promise<JoinReply> {
    if (typeof roomId !== "string" || !socket.data.user) return { ok: false, error: "bad room" };
    if (socket.data.roomId) return { ok: false, error: "already joined" };
    let canEdit: boolean, canFrame: boolean, color: string;
    try {
      ({ canEdit, canFrame, color } = await this.rooms.access(roomId, socket.data.user));
    } catch {
      return { ok: false, error: "ไม่พบห้องนี้ หรือคุณไม่ได้อยู่ในห้องนี้" };
    }
    Object.assign(socket.data, { roomId, canEdit, canFrame, color });
    return { ok: true, canEdit, canFrame, color, ...(await this.enter(socket, roomId)) };
  }

  /** Watch a room by its presentation link: the board and everyone's cursors, read-only, without signing in. */
  @SubscribeMessage("watch")
  async watch(@ConnectedSocket() socket: BoardSocket, @MessageBody() token: unknown): Promise<WatchReply> {
    if (socket.data.roomId) return { ok: false, error: "already joined" };
    const room = typeof token === "string" && token ? await this.prisma.db.room.findUnique({ where: { presentToken: token } }) : null;
    if (!room) return { ok: false, error: "ลิงก์นำเสนอนี้ใช้ไม่ได้ หรือเจ้าของห้องปิดการนำเสนอแล้ว" };
    socket.data.roomId = room.id;
    return { ok: true, name: room.name, cursorFadeSec: room.cursorFadeSec, ...(await this.enter(socket, room.id)) };
  }

  /** Join inside the lock, so no edit lands between reading the board and receiving the room's diffs. */
  private enter(socket: BoardSocket, roomId: string) {
    return this.boards.lock(roomId, async () => {
      const records = await this.boards.load(roomId);
      await socket.join(roomId);
      const peers = (await this.io.in(roomId).fetchSockets())
        .filter((s) => s.id !== socket.id && s.data.presence)
        .map((s) => ({ from: s.id, record: s.data.presence! }));
      return { records, peers };
    });
  }

  @SubscribeMessage("diff")
  async diff(@ConnectedSocket() socket: BoardSocket, @MessageBody() body: unknown) {
    const { roomId } = socket.data;
    if (!roomId || !socket.data.user) return;
    const parsed = boardDiff.safeParse(body);
    // Presentation screens: their ids start with SCREEN_ID (the first one is SCREEN_ID itself).
    const touchesScreen =
      parsed.success && (parsed.data.put.some((r) => r.id.startsWith(SCREEN_ID) || (r as { type?: unknown }).type === "screen") || parsed.data.remove.some((id) => id.startsWith(SCREEN_ID)));
    if (!parsed.success || !socket.data.canEdit || (touchesScreen && !socket.data.canFrame)) {
      // Undo the client's local change by handing it the board as stored.
      await this.boards.lock(roomId, async () => {
        socket.emit("reset", { records: await this.boards.load(roomId), canEdit: !!socket.data.canEdit, canFrame: !!socket.data.canFrame });
      });
      return;
    }
    const diff = { ...parsed.data, put: parsed.data.put as BoardRecord[] };
    await this.boards.lock(roomId, async () => {
      await this.boards.apply(roomId, diff);
      this.io.to(roomId).emit("diff", { ...diff, from: socket.id });
    });
  }

  @SubscribeMessage("presence")
  presence(@ConnectedSocket() socket: BoardSocket, @MessageBody() body: unknown) {
    const { roomId, user } = socket.data;
    const parsed = presenceRecord.safeParse(body);
    if (!roomId || !user || !parsed.success || parsed.data.userId !== boardUserId(user.id)) return;
    // The name and colour are the server's, so no one shows up as someone else or in a colour they weren't given.
    const record = { ...parsed.data, userName: user.displayName, color: socket.data.color } as BoardRecord;
    socket.data.presence = record;
    socket.to(roomId).volatile.emit("presence", { from: socket.id, record });
  }

  async handleDisconnect(socket: BoardSocket) {
    const { roomId } = socket.data;
    if (!roomId) return;
    this.io.to(roomId).emit("leave", { from: socket.id });
    if (!this.io.sockets.adapter.rooms.get(roomId)?.size) {
      await this.boards.evict(roomId).catch((e: unknown) => this.log.error(`evict ${roomId} failed`, e as Error));
    }
  }

  /** The owner changed who may edit or move the frame: tell everyone in the room what they may do now. */
  async refreshAccess(roomId: string) {
    for (const socket of await this.io.in(roomId).fetchSockets()) {
      if (!socket.data.user) continue;
      const access = await this.rooms.access(roomId, socket.data.user).catch(() => ({ canEdit: false, canFrame: false }));
      Object.assign(socket.data, { canEdit: access.canEdit, canFrame: access.canFrame });
      socket.emit("access", { canEdit: access.canEdit, canFrame: access.canFrame });
    }
  }

  /** A member's colour changed: their cursor and laser take it now, and everyone in the room is told. */
  async setColor(roomId: string, userId: string, color: string) {
    for (const socket of await this.io.in(roomId).fetchSockets()) {
      if (socket.data.user?.id !== userId) continue;
      socket.data.color = color;
      if (socket.data.presence) {
        socket.data.presence = { ...socket.data.presence, color };
        this.io.to(roomId).except(socket.id).emit("presence", { from: socket.id, record: socket.data.presence });
      }
    }
    this.io.to(roomId).emit("color", { userId, color });
  }

  /** Presentation viewers of a room. */
  private async viewers(roomId: string) {
    return (await this.io.in(roomId).fetchSockets()).filter((s) => !s.data.user);
  }

  /** The presentation was turned off or its link replaced: its viewers leave. */
  async closePresentation(roomId: string) {
    for (const socket of await this.viewers(roomId)) {
      socket.emit("kicked", { reason: "closed" });
      socket.disconnect(true);
    }
  }

  async presentSettings(roomId: string, cursorFadeSec: number) {
    for (const socket of await this.viewers(roomId)) socket.emit("present", { cursorFadeSec });
  }

  /** People and presentation viewers connected, by room id. */
  async online(): Promise<Map<string, number>> {
    const count = new Map<string, number>();
    for (const socket of await this.io.fetchSockets()) if (socket.data.roomId) count.set(socket.data.roomId, (count.get(socket.data.roomId) ?? 0) + 1);
    return count;
  }

  /** The account was suspended: close its sockets in every room. */
  async kickUser(userId: string) {
    for (const socket of await this.io.fetchSockets()) {
      if (socket.data.user?.id !== userId) continue;
      socket.emit("kicked", { reason: "suspended" });
      socket.disconnect(true);
    }
  }

  /** Send someone (or everyone, when the room is deleted) out of the room. */
  async kick(roomId: string, reason: "banned" | "deleted", userId?: string) {
    for (const socket of await this.io.in(roomId).fetchSockets()) {
      if (userId && socket.data.user?.id !== userId) continue;
      socket.emit("kicked", { reason });
      socket.disconnect(true);
    }
    if (reason === "deleted") await this.boards.drop(roomId);
  }
}
