import { randomBytes } from "node:crypto";
import type { Readable } from "node:stream";
import { GetObjectCommand, NoSuchKey, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  Inject,
  NotFoundException,
  Param,
  PayloadTooLargeException,
  Post,
  Res,
  ServiceUnavailableException,
  StreamableFile,
  UnsupportedMediaTypeException,
} from "@nestjs/common";
import type { Response } from "express";
import type { User } from "@board/db/client";
import { API_PREFIX } from "@board/shared/api";
import { ASSET_MAX_BYTES, ASSET_TYPES } from "@board/shared/board";
import { CurrentUser, Public } from "../auth/access.js";
import { ENV, type Env } from "../env.js";
import { RoomsService } from "../rooms/rooms.service.js";

const NAME = /^[\w-]+\.(webp|png|jpg|gif)$/;
const ROOM = /^[\w-]+$/;

/**
 * Board pictures as files in Cloudflare R2, so the board itself only holds their links. Anyone with a picture's
 * link can see it (presentation viewers don't sign in); the names are random.
 * shortcut: a picture removed from the board stays in the bucket; add a sweep if storage grows.
 */
@Controller()
export class AssetsController {
  private readonly s3: S3Client | null;
  private readonly bucket: string;

  constructor(
    @Inject(ENV) env: Env,
    @Inject(RoomsService) private readonly rooms: RoomsService,
  ) {
    const { S3_ENDPOINT: endpoint, S3_BUCKET: bucket, S3_ACCESS_KEY_ID: accessKeyId, S3_SECRET_ACCESS_KEY: secretAccessKey } = env;
    this.bucket = bucket ?? "";
    this.s3 = endpoint && bucket && accessKeyId && secretAccessKey ? new S3Client({ endpoint, region: "auto", forcePathStyle: true, credentials: { accessKeyId, secretAccessKey } }) : null;
  }

  /** Store a picture for a room's board. 503 without storage set up: the board then keeps the picture inline. */
  @Post("rooms/:id/assets")
  async upload(@CurrentUser() user: User, @Param("id") id: string, @Headers("content-type") type: string | undefined, @Body() body: unknown): Promise<{ src: string }> {
    if (!this.s3) throw new ServiceUnavailableException("ยังไม่ได้ตั้งที่เก็บรูป");
    const { canEdit } = await this.rooms.access(id, user);
    if (!canEdit) throw new ForbiddenException("ห้องนี้ดูได้อย่างเดียว");
    const ext = ASSET_TYPES[type as keyof typeof ASSET_TYPES];
    if (!ext || !Buffer.isBuffer(body) || !body.length) throw new UnsupportedMediaTypeException("รับเฉพาะรูป WebP, PNG, JPEG หรือ GIF");
    if (body.length > ASSET_MAX_BYTES) throw new PayloadTooLargeException("รูปใหญ่เกินไป");
    const key = `rooms/${id}/${randomBytes(16).toString("base64url")}.${ext}`;
    await this.s3.send(new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: body, ContentType: type }));
    return { src: `/${API_PREFIX}/assets/${key}` };
  }

  @Public()
  @Get("assets/rooms/:roomId/:name")
  async get(@Param("roomId") roomId: string, @Param("name") name: string, @Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    if (!this.s3 || !ROOM.test(roomId) || !NAME.test(name)) throw new NotFoundException("ไม่พบรูป");
    try {
      const object = await this.s3.send(new GetObjectCommand({ Bucket: this.bucket, Key: `rooms/${roomId}/${name}` }));
      res.set({ "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox" });
      return new StreamableFile(object.Body as Readable, { type: object.ContentType, length: object.ContentLength });
    } catch (err) {
      if (err instanceof NoSuchKey) throw new NotFoundException("ไม่พบรูป");
      throw err;
    }
  }
}
