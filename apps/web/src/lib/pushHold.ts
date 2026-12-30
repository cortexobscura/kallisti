// An idle user gets pushes while the app is open (see the server's
// sidecar/push.go): a page would then show its own notification next to the
// push in the same browser. Only the server knows whether a push went out
// (the user may be active on another device, or the chat had one within the
// minute). So the page of an idle user holds its notification for a moment,
// and drops it when the server says that this browser got the push. Any
// doubt shows it: late rather than never.

// The server answers once the push service took the push.
export const PUSH_WAIT_MS = 5000;

// A stored message's notification, and its chat (whether that is open is
// asked when it is shown).
export type Note = { title: string; body: string; channel: number };

// One per server session: a reconnect makes a new client, which shows what
// the old one held, by its own state. A logout clears it.
export const createPushHold = () => {
  let show: ((note: Note) => void) | null = null;
  // What to do on a push for a held message (null: forgotten), by message id.
  const held = new Map<number, (to: string | null) => void>();
  return {
    // The client that shows the notes; returns the way out. Without one,
    // a note that is due is dropped.
    showWith: (fn: (note: Note) => void) => {
      show = fn;
      return () => {
        if (show === fn) show = null;
      };
    },
    // endpoint: this browser's push subscription (null: none, nothing to
    // wait for).
    hold: (message: number, note: Note, endpoint: () => Promise<string | null>) => {
      const own = endpoint().catch(() => null);
      let over = false;
      // True the first time only.
      const end = () => {
        if (over) return false;
        clearTimeout(timer);
        held.delete(message);
        return (over = true);
      };
      const timer = setTimeout(() => end() && show?.(note), PUSH_WAIT_MS);
      held.set(message, (to) => (to === null ? void end() : void own.then((mine) => to === mine && end())));
      void own.then((mine) => mine === null && end() && show?.(note));
    },
    pushed: (message: number, to: string) => held.get(message)?.(to),
    clear: () => {
      for (const forget of [...held.values()]) forget(null);
    },
  };
};
export type PushHold = ReturnType<typeof createPushHold>;
