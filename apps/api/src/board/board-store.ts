import { Inject, Injectable, Logger } from "@nestjs/common";
import { Interval } from "@nestjs/schedule";
import type { BoardDiff, BoardRecords } from "@board/shared/board";
import { PrismaService } from "../prisma/prisma.service.js";
import { RedisService } from "../redis/redis.service.js";

const key = (roomId: string) => `board:${roomId}`;
const DIRTY = "board:dirty";
/** A field every loaded board hash carries, so "not in Redis" and "empty board" differ. */
const LOADED = "@";
export const FLUSH_EVERY_MS = 15 * 60_000;

/**
 * Live boards in Redis: one hash per room (record id → JSON), loaded from Postgres on first use and written
 * back every 15 minutes, when the last person leaves, and before being evicted.
 */
@Injectable()
export class BoardStore {
  private readonly log = new Logger(BoardStore.name);
  /** One queue per room, so a load, an edit and a flush of the same board never interleave. */
  private readonly queues = new Map<string, Promise<unknown>>();
  /** When the last flush round finished; null until the first one since the api started. */
  lastFlushAt: Date | null = null;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(RedisService) private readonly redis: RedisService,
  ) {}

  /** Run `fn` after everything queued for this room. */
  lock<T>(roomId: string, fn: () => Promise<T>): Promise<T> {
    const run = (this.queues.get(roomId) ?? Promise.resolve()).then(fn, fn);
    const tail = run.catch(() => {});
    this.queues.set(roomId, tail);
    void tail.then(() => this.queues.get(roomId) === tail && this.queues.delete(roomId));
    return run;
  }

  /** The board's records, from Redis or else from its Postgres snapshot. Call inside lock(). */
  async load(roomId: string): Promise<BoardRecords> {
    const hash = await this.redis.client.hgetall(key(roomId));
    if (hash[LOADED]) return parse(hash);
    const snapshot = await this.prisma.db.boardSnapshot.findUnique({ where: { roomId } });
    const records = (snapshot?.records ?? {}) as BoardRecords;
    const fields = Object.fromEntries(Object.entries(records).map(([id, r]) => [id, JSON.stringify(r)]));
    await this.redis.client.hset(key(roomId), { ...fields, [LOADED]: "1" });
    return records;
  }

  /** Store an edit. Call inside lock(). */
  async apply(roomId: string, diff: Pick<BoardDiff, "put" | "remove">) {
    // Not load(): that reads and parses the whole board (pictures included) on every drag step.
    if (!(await this.redis.client.hexists(key(roomId), LOADED))) await this.load(roomId);
    const tx = this.redis.client.multi();
    if (diff.put.length) tx.hset(key(roomId), Object.fromEntries(diff.put.map((r) => [r.id, JSON.stringify(r)])));
    if (diff.remove.length) tx.hdel(key(roomId), ...diff.remove);
    tx.sadd(DIRTY, roomId);
    await tx.exec();
  }

  /** Write the board to Postgres if it changed since the last flush. Call inside lock(). */
  async flush(roomId: string) {
    if (!(await this.redis.client.sismember(DIRTY, roomId))) return;
    const hash = await this.redis.client.hgetall(key(roomId));
    if (hash[LOADED]) {
      const records = parse(hash);
      const room = await this.prisma.db.room.findUnique({ where: { id: roomId }, select: { id: true } });
      if (room) {
        // Opening a new room stores its blank first page; only a board with something drawn counts as activity.
        const drawn = Object.values(records).some((r) => r.typeName === "shape");
        await this.prisma.db.$transaction([
          this.prisma.db.boardSnapshot.upsert({ where: { roomId }, create: { roomId, records: records as object }, update: { records: records as object } }),
          ...(drawn ? [this.prisma.db.room.update({ where: { id: roomId }, data: { activityAt: new Date() } })] : []),
        ]);
      } else await this.redis.client.del(key(roomId)); // the room was deleted
    }
    await this.redis.client.srem(DIRTY, roomId);
  }

  /** Flush, then drop the board from Redis (nobody is in the room). */
  evict(roomId: string) {
    return this.lock(roomId, async () => {
      await this.flush(roomId);
      await this.redis.client.del(key(roomId));
    });
  }

  /** The room was deleted. */
  drop(roomId: string) {
    return this.lock(roomId, async () => {
      await this.redis.client.multi().del(key(roomId)).srem(DIRTY, roomId).exec();
    });
  }

  @Interval(FLUSH_EVERY_MS)
  async flushAll() {
    for (const roomId of await this.redis.client.smembers(DIRTY)) {
      await this.lock(roomId, () => this.flush(roomId)).catch((e: unknown) => this.log.error(`flush ${roomId} failed`, e as Error));
    }
    this.lastFlushAt = new Date();
  }

  /** Boards held in Redis, and the rooms whose edits wait for the next flush. */
  async status() {
    let live = 0;
    for await (const keys of this.redis.client.scanStream({ match: "board:*", count: 500 })) live += (keys as string[]).filter((k) => k !== DIRTY).length;
    return { liveBoards: live, unsaved: new Set(await this.redis.client.smembers(DIRTY)) };
  }
}

function parse(hash: Record<string, string>): BoardRecords {
  const records: BoardRecords = {};
  for (const [id, json] of Object.entries(hash)) if (id !== LOADED) records[id] = JSON.parse(json) as BoardRecords[string];
  return records;
}
