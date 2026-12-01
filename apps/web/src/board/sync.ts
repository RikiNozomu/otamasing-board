import type { BoardRecord, BoardRecords, ClientEvents, ServerEvents } from "@board/shared/board";
import { io, type Socket } from "socket.io-client";
import { createPresenceStateDerivation, type Editor, react, type Signal, type TLRecord, type TLUser } from "tldraw";
import { Pending } from "./pending";

export type BoardStatus = "connecting" | "online" | "offline";

type Callbacks = {
  onStatus: (s: BoardStatus) => void;
  onAccess: (canEdit: boolean) => void;
  onKicked: (reason: "banned" | "deleted") => void;
  onError: (message: string) => void;
};

const PRESENCE_EVERY_MS = 50;

/**
 * Keep an editor's board in step with the room over socket.io: send our edits, apply everyone else's,
 * and show their cursors. The board is read-only while offline or when the owner made it view-only.
 * Returns a function that disconnects.
 */
export function syncBoard(editor: Editor, roomId: string, $user: Signal<TLUser | null>, cb: Callbacks): () => void {
  const socket: Socket<ServerEvents, ClientEvents> = io({ transports: ["websocket"] });
  const store = editor.store;
  const pending = new Pending();
  const peers = new Map<string, TLRecord["id"]>(); // socket id → their presence record
  let joined = false;
  let canEdit = false;

  const isDocument = (r: TLRecord) => store.scopedTypes.document.has(r.typeName);
  const setReadonly = () => editor.updateInstanceState({ isReadonly: !(joined && canEdit) });
  const remote = (fn: () => void) => store.mergeRemoteChanges(fn);

  function send(put: TLRecord[], remove: string[]) {
    if (!joined || !canEdit || (!put.length && !remove.length)) return;
    const seq = pending.sent([...put.map((r) => r.id), ...remove]);
    socket.emit("diff", { seq, put: put as unknown as BoardRecord[], remove });
  }

  /** Make the local board the server's board. */
  function load(records: BoardRecords) {
    pending.clear();
    const local = store.allRecords().filter(isDocument);
    if (!Object.keys(records).length) {
      // A new room: the first editor in it stores the default page.
      send(local, []);
      return;
    }
    remote(() => {
      store.put(Object.values(records) as unknown as TLRecord[]);
      const stale = local.filter((r) => !records[r.id]).map((r) => r.id);
      if (stale.length) store.remove(stale);
    });
  }

  function dropPeers() {
    const ids = [...peers.values()].filter((id) => store.has(id));
    peers.clear();
    if (ids.length) remote(() => store.remove(ids));
  }

  function putPeer(from: string, record: BoardRecord) {
    peers.set(from, record.id as TLRecord["id"]);
    remote(() => store.put([record as unknown as TLRecord]));
  }

  socket.on("connect", () => {
    socket.emit("join", roomId, (reply) => {
      if (!reply.ok) return cb.onError(reply.error);
      joined = true;
      canEdit = reply.canEdit;
      setReadonly();
      cb.onAccess(canEdit);
      load(reply.records);
      for (const p of reply.peers) putPeer(p.from, p.record);
      cb.onStatus("online");
    });
  });
  socket.on("connect_error", (e) => {
    if (e.message === "login") window.location.assign("/login");
    else cb.onStatus("offline");
  });
  socket.on("disconnect", () => {
    joined = false;
    setReadonly();
    dropPeers();
    cb.onStatus("offline");
  });

  socket.on("diff", (d) => {
    const ids = [...d.put.map((r) => r.id), ...d.remove];
    if (d.from === socket.id) return pending.echoed(d.seq, ids);
    const put = d.put.filter((r) => pending.accepts(r.id)) as unknown as TLRecord[];
    const remove = d.remove.filter((id) => pending.accepts(id) && store.has(id as TLRecord["id"])) as TLRecord["id"][];
    if (!put.length && !remove.length) return;
    remote(() => {
      if (put.length) store.put(put);
      if (remove.length) store.remove(remove);
    });
  });
  socket.on("reset", (m) => {
    canEdit = m.canEdit;
    setReadonly();
    load(m.records);
  });
  socket.on("access", (m) => {
    canEdit = m.canEdit;
    setReadonly();
    cb.onAccess(canEdit);
  });
  socket.on("kicked", (m) => cb.onKicked(m.reason));
  socket.on("presence", (m) => putPeer(m.from, m.record));
  socket.on("leave", (m) => {
    const id = peers.get(m.from);
    peers.delete(m.from);
    if (id && store.has(id)) remote(() => store.remove([id]));
  });

  const stopListening = store.listen(
    ({ changes }) =>
      send([...Object.values(changes.added), ...Object.values(changes.updated).map(([, to]) => to)], Object.keys(changes.removed)),
    { source: "user", scope: "document" },
  );

  // Our cursor, selection and laser, at most every 50 ms.
  const $presence = createPresenceStateDerivation($user)(store);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stopPresence = react("send presence", () => {
    $presence.get();
    timer ??= setTimeout(() => {
      timer = undefined;
      const p = $presence.get();
      if (p && joined) socket.volatile.emit("presence", p as unknown as BoardRecord);
    }, PRESENCE_EVERY_MS);
  });

  setReadonly();
  return () => {
    stopListening();
    stopPresence();
    clearTimeout(timer);
    socket.disconnect();
  };
}
