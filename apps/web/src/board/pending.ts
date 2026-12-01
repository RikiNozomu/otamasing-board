/**
 * Which records this client changed and the server hasn't echoed yet.
 *
 * The server stores every edit in one order and echoes each diff to the whole room, sender included. While
 * our own edit to a record is on its way, a remote edit to that record was stored *before* ours, so ours will
 * win: skip the remote one. Once our echo arrives the record is settled and remote edits apply again. That
 * way every client ends on the board the server stored, without undoing local edits mid-drag.
 */
export class Pending {
  private seq = 0;
  private readonly bySeq = new Map<string, number>();

  /** Mark records as sent; returns the diff's seq. */
  sent(ids: Iterable<string>): number {
    this.seq += 1;
    for (const id of ids) this.bySeq.set(id, this.seq);
    return this.seq;
  }

  /** Our diff `seq` came back. */
  echoed(seq: number, ids: Iterable<string>) {
    for (const id of ids) if (this.bySeq.get(id) === seq) this.bySeq.delete(id);
  }

  /** Whether a remote edit to this record should apply now. */
  accepts(id: string): boolean {
    return !this.bySeq.has(id);
  }

  /** After a reconnect or reset the server's board is the truth again. */
  clear() {
    this.bySeq.clear();
  }
}
