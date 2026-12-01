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
  type ServerEvents,
} from "@board/shared/board";
import { SessionService } from "../auth/session.service.js";
import { RoomsService } from "../rooms/rooms.service.js";
import { BoardStore } from "./board-store.js";

type SocketData = { user: User; roomId?: string; canEdit?: boolean; presence?: BoardRecord };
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
  ) {}

  afterInit(io: BoardServer) {
    io.use((socket, next) => {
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
    if (typeof roomId !== "string") return { ok: false, error: "bad room" };
    if (socket.data.roomId) return { ok: false, error: "already joined" };
    let canEdit: boolean;
    try {
      ({ canEdit } = await this.rooms.access(roomId, socket.data.user));
    } catch {
      return { ok: false, error: "ไม่พบห้องนี้ หรือคุณไม่ได้อยู่ในห้องนี้" };
    }
    Object.assign(socket.data, { roomId, canEdit });
    // Join inside the lock, so no edit lands between reading the board and receiving the room's diffs.
    return this.boards.lock(roomId, async () => {
      const records = await this.boards.load(roomId);
      await socket.join(roomId);
      const peers = (await this.io.in(roomId).fetchSockets())
        .filter((s) => s.id !== socket.id && s.data.presence)
        .map((s) => ({ from: s.id, record: s.data.presence! }));
      return { ok: true, records, canEdit, peers };
    });
  }

  @SubscribeMessage("diff")
  async diff(@ConnectedSocket() socket: BoardSocket, @MessageBody() body: unknown) {
    const { roomId } = socket.data;
    if (!roomId) return;
    const parsed = boardDiff.safeParse(body);
    if (!parsed.success || !socket.data.canEdit) {
      // Undo the client's local change by handing it the board as stored.
      await this.boards.lock(roomId, async () => {
        socket.emit("reset", { records: await this.boards.load(roomId), canEdit: !!socket.data.canEdit });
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
    if (!roomId || !parsed.success || parsed.data.userId !== boardUserId(user.id)) return;
    const record = { ...parsed.data, userName: user.displayName } as BoardRecord;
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

  /** The owner changed who may edit: tell everyone in the room what they may do now. */
  async refreshAccess(roomId: string) {
    for (const socket of await this.io.in(roomId).fetchSockets()) {
      const { canEdit } = await this.rooms.access(roomId, socket.data.user).catch(() => ({ canEdit: false }));
      socket.data.canEdit = canEdit;
      socket.emit("access", { canEdit });
    }
  }

  /** Send someone (or everyone, when the room is deleted) out of the room. */
  async kick(roomId: string, reason: "banned" | "deleted", userId?: string) {
    for (const socket of await this.io.in(roomId).fetchSockets()) {
      if (userId && socket.data.user.id !== userId) continue;
      socket.emit("kicked", { reason });
      socket.disconnect(true);
    }
    if (reason === "deleted") await this.boards.drop(roomId);
  }
}
