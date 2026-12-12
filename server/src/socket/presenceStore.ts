export class PresenceStore {
  private readonly userSockets = new Map<string, Set<string>>();
  private readonly lastSeenMs = new Map<string, number>();

  addSocket(uid: string, socketId: string): { becameOnline: boolean } {
    let sockets = this.userSockets.get(uid);
    const wasOffline = !sockets || sockets.size === 0;
    if (!sockets) {
      sockets = new Set<string>();
      this.userSockets.set(uid, sockets);
    }
    sockets.add(socketId);
    this.lastSeenMs.set(uid, Date.now());
    return { becameOnline: wasOffline };
  }

  removeSocket(uid: string, socketId: string): { becameOffline: boolean; lastSeenMs: number } {
    const sockets = this.userSockets.get(uid);
    const now = Date.now();
    this.lastSeenMs.set(uid, now);
    if (!sockets) {
      return { becameOffline: false, lastSeenMs: now };
    }
    sockets.delete(socketId);
    if (sockets.size === 0) {
      this.userSockets.delete(uid);
      return { becameOffline: true, lastSeenMs: now };
    }
    return { becameOffline: false, lastSeenMs: now };
  }

  isOnline(uid: string): boolean {
    const sockets = this.userSockets.get(uid);
    return Boolean(sockets && sockets.size > 0);
  }

  getOnlineUids(): string[] {
    return Array.from(this.userSockets.keys());
  }
}
