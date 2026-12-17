// Bound repeat suppression to this parent and its current user request.
const WINDOW_MS = 5 * 60_000;
const MAX_ACKS = 256;

export class MessageRepeatGuard {
  private readonly scopes = new Map<string, Map<string, number>>();

  clear(session: string): void {
    this.scopes.delete(session);
  }

  begin(session: string, name: string, message: string, now = Date.now()): ((acknowledged: boolean) => void) | undefined {
    let scope = this.scopes.get(session);
    if (!scope) {
      scope = new Map();
      this.scopes.set(session, scope);
    }
    for (const [key, expires] of scope) {
      if (expires <= now) scope.delete(key);
    }
    const key = JSON.stringify([name.trim(), message.trim()]);
    if (scope.has(key)) return;
    scope.set(key, Infinity);
    return (acknowledged) => {
      if (!acknowledged) {
        scope.delete(key);
        return;
      }
      scope.set(key, now + WINDOW_MS);
      let remaining = scope.size - MAX_ACKS;
      if (remaining > 0) {
        for (const [old, expires] of scope) {
          if (expires === Infinity || old === key) continue;
          scope.delete(old);
          if (--remaining === 0) break;
        }
      }
    };
  }
}
