import type { BoardRecord, BoardRecords, ClientEvents, KickReason, ServerEvents } from "@board/shared/board";
import { io, type Socket } from "socket.io-client";
import { atom, createPresenceStateDerivation, createUserId, type Editor, InstancePresenceRecordType, type TLPageId, react, type Signal, type TLRecord, type TLUser } from "tldraw";
import { Pending } from "./pending";
import { $canFrame } from "./screen";

export type BoardStatus = "connecting" | "online" | "offline";

type Callbacks = {
  onStatus: (s: BoardStatus) => void;
  onAccess?: (canEdit: boolean) => void;
  onKicked: (reason: KickReason) => void;
  onError: (message: string) => void;
  /** A member's cursor and laser colour in the room: ours (no user id) on joining, and anyone's whenever it changes. */
  onColor?: (userId: string | undefined, color: string) => void;
  /** Presentation view: the room's name and how long an idle cursor stays. */
  onPresent?: (m: { name?: string; cursorFadeSec: number }) => void;
};
/** A member joins a room by its id; the presentation view watches by the presentation link's token. */
export type BoardTarget = { roomId: string } | { watch: string };

const PRESENCE_EVERY_MS = 50;

/**
 * Keep an editor's board in step with the room over socket.io: send our edits, apply everyone else's,
 * and show their cursors. The board is read-only while offline or when the owner made it view-only, and always
 * for a presentation viewer, who sends nothing. Returns a function that disconnects.
 */
export function syncBoard(editor: Editor, target: BoardTarget, $user: Signal<TLUser | null> | null, cb: Callbacks): () => void {
  const watching = "watch" in target;
  const socket: Socket<ServerEvents, ClientEvents> = io({ transports: ["websocket"], auth: watching ? { present: true } : {} });
  const store = editor.store;
  const pending = new Pending();
  const peers = new Map<string, { id: TLRecord["id"]; sent: unknown; seen: number }>(); // socket id → their presence
  let joined = false;
  let canEdit = false;

  const isDocument = (r: TLRecord) => store.scopedTypes.document.has(r.typeName);
  const setReadonly = () => editor.updateInstanceState({ isReadonly: watching || !(joined && canEdit) });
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
    const ids = [...peers.values()].map((p) => p.id).filter((id) => store.has(id));
    peers.clear();
    if (ids.length) remote(() => store.remove(ids));
  }

  /** Their activity time by our clock, so an idle cursor fades on time however far apart the two clocks are. */
  function putPeer(from: string, record: BoardRecord) {
    const old = peers.get(from);
    const sent = record.lastActivityTimestamp;
    const seen = old && old.sent === sent ? old.seen : Date.now();
    peers.set(from, { id: record.id as TLRecord["id"], sent, seen });
    remote(() => store.put([{ ...record, lastActivityTimestamp: seen } as unknown as TLRecord]));
  }

  socket.on("connect", () => {
    const enter = (records: BoardRecords, peerList: { from: string; record: BoardRecord }[]) => {
      joined = true;
      setReadonly();
      load(records);
      for (const p of peerList) putPeer(p.from, p.record);
      cb.onStatus("online");
    };
    if ("watch" in target)
      return socket.emit("watch", target.watch, (reply) => {
        if (!reply.ok) return cb.onError(reply.error);
        cb.onPresent?.({ name: reply.name, cursorFadeSec: reply.cursorFadeSec });
        enter(reply.records, reply.peers);
      });
    socket.emit("join", target.roomId, (reply) => {
      if (!reply.ok) return cb.onError(reply.error);
      canEdit = reply.canEdit;
      $canFrame.set(reply.canFrame);
      cb.onAccess?.(canEdit);
      cb.onColor?.(undefined, reply.color);
      enter(reply.records, reply.peers);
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
    $canFrame.set(m.canFrame);
    setReadonly();
    load(m.records);
  });
  socket.on("access", (m) => {
    canEdit = m.canEdit;
    $canFrame.set(m.canFrame);
    setReadonly();
    cb.onAccess?.(canEdit);
  });
  socket.on("present", (m) => cb.onPresent?.(m));
  socket.on("color", (m) => cb.onColor?.(m.userId, m.color));
  socket.on("kicked", (m) => cb.onKicked(m.reason));
  socket.on("presence", (m) => putPeer(m.from, m.record));
  socket.on("leave", (m) => {
    const id = peers.get(m.from)?.id;
    peers.delete(m.from);
    if (id && store.has(id)) remote(() => store.remove([id]));
  });

  const stopListening = store.listen(
    ({ changes }) =>
      send([...Object.values(changes.added), ...Object.values(changes.updated).map(([, to]) => to)], Object.keys(changes.removed)),
    { source: "user", scope: "document" },
  );

  // Our cursor, selection and laser, at most every 50 ms. A presentation viewer has none.
  const $presence = createPresenceStateDerivation($user ?? atom("no user", null))(store);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stopPresence = react("send presence", () => {
    if (watching) return;
    $presence.get();
    timer ??= setTimeout(() => {
      timer = undefined;
      const p = $presence.get();
      if (p && joined) socket.volatile.emit("presence", p as unknown as BoardRecord);
    }, PRESENCE_EVERY_MS);
  });

  // tldraw only keeps our pointer up to date while someone else is here, but presentation viewers send no
  // presence. shortcut: a placeholder collaborator on no page stands in for them; drop it if tldraw grows an option.
  if (!watching)
    remote(() =>
      store.put([
        InstancePresenceRecordType.create({
          id: InstancePresenceRecordType.createId("viewers"),
          userId: createUserId("viewers"),
          userName: "",
          currentPageId: "page:viewers" as TLPageId,
        }),
      ]),
    );

  setReadonly();
  return () => {
    stopListening();
    stopPresence();
    clearTimeout(timer);
    $canFrame.set(false);
    socket.disconnect();
  };
}
