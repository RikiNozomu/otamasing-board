import type { ApiErrorBody } from "@board/shared/auth";

/** An answer from the api that wasn't 2xx; `message` is the api's own (Thai) text. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Call the api on the same origin. JSON in and out unless `body` is a Blob. */
export async function api<T = void>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const isBlob = init.body instanceof Blob;
  const res = await fetch(`/api${path}`, {
    method: init.method ?? (init.body === undefined ? "GET" : "POST"),
    headers: init.body === undefined ? undefined : { "content-type": isBlob ? (init.body as Blob).type : "application/json" },
    body: init.body === undefined ? undefined : isBlob ? (init.body as Blob) : JSON.stringify(init.body),
    credentials: "same-origin",
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as ApiErrorBody | null;
    throw new ApiError(res.status, typeof body?.message === "string" ? body.message : "เกิดข้อผิดพลาด ลองใหม่อีกครั้ง");
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}
