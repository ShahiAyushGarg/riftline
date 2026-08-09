import type { ClientMessage, ServerMessage } from "@/shared/types";

export type ConnStatus = "idle" | "connecting" | "open" | "reconnecting" | "lost";

type Handler = (msg: ServerMessage) => void;

function resolveUrl(): string {
  const env = import.meta.env["VITE_GAME_SERVER_URL"] as string | undefined;
  if (env && env.length > 0) return env;
  if (typeof window === "undefined") return "ws://localhost:3001";
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  // default dev assumption: game server on :3001 of the same host
  return `${proto}//${window.location.hostname}:3001`;
}

export class NetClient {
  private ws: WebSocket | null = null;
  private handlers = new Set<Handler>();
  private statusHandlers = new Set<(s: ConnStatus, detail?: string) => void>();
  private queue: ClientMessage[] = [];
  private attempts = 0;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private closedByUser = false;

  status: ConnStatus = "idle";
  playerId = "";
  sessionToken: string | null = null;
  ping = 0;
  url = "";

  onMessage(h: Handler) {
    this.handlers.add(h);
    return () => this.handlers.delete(h);
  }

  onStatus(h: (s: ConnStatus, detail?: string) => void) {
    this.statusHandlers.add(h);
    return () => this.statusHandlers.delete(h);
  }

  private setStatus(s: ConnStatus, detail?: string) {
    this.status = s;
    this.statusHandlers.forEach((h) => h(s, detail));
  }

  connect(name: string) {
    this.closedByUser = false;
    this.url = resolveUrl();
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    this.setStatus(this.attempts > 0 ? "reconnecting" : "connecting");
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.url);
    } catch {
      this.scheduleReconnect(name);
      return;
    }
    this.ws = ws;

    ws.onopen = () => {
      this.attempts = 0;
      this.setStatus("open");
      this.rawSend(
        this.sessionToken
          ? { t: "hello", name, sessionToken: this.sessionToken }
          : { t: "hello", name },
      );
      const q = this.queue;
      this.queue = [];
      q.forEach((m) => this.rawSend(m));
      if (this.pingTimer === null) {
        this.pingTimer = window.setInterval(() => {
          this.rawSend({ t: "ping", ts: Date.now() });
        }, 2000);
      }
    };

    ws.onmessage = (ev) => {
      let msg: ServerMessage;
      try {
        msg = JSON.parse(ev.data as string) as ServerMessage;
      } catch {
        return;
      }
      if (msg.t === "welcome") {
        this.playerId = msg.id;
        this.sessionToken = msg.sessionToken;
      } else if (msg.t === "pong") {
        this.ping = Math.round(Date.now() - msg.ts);
      }
      this.handlers.forEach((h) => h(msg));
    };

    ws.onerror = () => {
      /* handled by onclose */
    };

    ws.onclose = () => {
      if (this.pingTimer !== null) {
        window.clearInterval(this.pingTimer);
        this.pingTimer = null;
      }
      this.ws = null;
      if (this.closedByUser) {
        this.setStatus("idle");
        return;
      }
      this.scheduleReconnect(name);
    };
  }

  private scheduleReconnect(name: string) {
    this.attempts += 1;
    if (this.attempts > 6) {
      this.setStatus("lost", "CONNECTION LOST");
      return;
    }
    this.setStatus("reconnecting", `Attempt ${this.attempts}/6`);
    const delay = Math.min(500 * 2 ** (this.attempts - 1), 6000);
    if (this.reconnectTimer !== null) window.clearTimeout(this.reconnectTimer);
    this.reconnectTimer = window.setTimeout(() => this.connect(name), delay);
  }

  retryNow(name: string) {
    this.attempts = 0;
    this.connect(name);
  }

  private rawSend(msg: ClientMessage) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
      return true;
    }
    return false;
  }

  send(msg: ClientMessage) {
    if (!this.rawSend(msg)) {
      // only queue low-frequency intent messages
      if (msg.t !== "input" && msg.t !== "shoot" && msg.t !== "ping") {
        this.queue.push(msg);
        if (this.queue.length > 10) this.queue.shift();
      }
    }
  }

  disconnect() {
    this.closedByUser = true;
    this.sessionToken = null;
    if (this.reconnectTimer !== null) window.clearTimeout(this.reconnectTimer);
    this.ws?.close();
    this.ws = null;
    this.setStatus("idle");
  }
}

export const net = new NetClient();
