import type { HAState } from '../types';

export type HAConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error' | 'auth_error';

export interface HACallbacks {
  onStateChanged?: (entityId: string, state: HAState) => void;
  onInitialStates?: (states: HAState[]) => void;
  onStatusChanged?: (status: HAConnectionStatus) => void;
}

/** Minimal interface shared by HAConnection and DemoHAConnection. */
export interface HALike {
  callService(domain: string, service: string, entityId: string, data?: Record<string, unknown>): Promise<void>;
  request(msg: Record<string, unknown>): Promise<unknown>;
  /**
   * Subscribe to a WS command that pushes events (e.g. calendar/event/subscribe).
   * Live connections renew it after every reconnect; the returned function ends it.
   */
  subscribe?(msg: Record<string, unknown>, onEvent: (event: unknown) => void): () => void;
  readonly isConnected: boolean;
  /** Tear down the current socket and reconnect immediately. */
  forceReconnect(): void;
  /**
   * Check that the socket is still alive (ping) and reconnect only when it is
   * not. Use after the app returns from the background instead of forceReconnect.
   */
  verify?(timeoutMs?: number): void;
  dispose(): void;
}

interface Subscription { msg: Record<string, unknown>; onEvent: (event: unknown) => void; id: number | null; failures: number; retry?: ReturnType<typeof setTimeout> }

/** Module-level reference to the active HA connection (set by Dashboard). */
let activeConnection: HALike | null = null;
export function setActiveHAConnection(conn: HALike | null) { activeConnection = conn; }
export function getActiveHAConnection(): HALike | null { return activeConnection; }

/** Window event for a failed device command; the board shows a short notice. */
export const COMMAND_FAILED_EVENT = 'hometwin:command-failed';
export type CommandFailureReason = 'offline' | 'failed';
export interface CommandFailedDetail { reason: CommandFailureReason; domain: string; service: string; entityId: string; }

export class CommandError extends Error {
  readonly reason: CommandFailureReason;
  constructor(reason: CommandFailureReason, message: string) { super(message); this.name = 'CommandError'; this.reason = reason; }
}

export function reportCommandFailure(detail: CommandFailedDetail): void {
  if (typeof window === 'undefined' || typeof CustomEvent !== 'function') return;
  window.dispatchEvent(new CustomEvent<CommandFailedDetail>(COMMAND_FAILED_EVENT, { detail }));
}

/**
 * Sends one device command. A missing connection or a failed call is logged,
 * reported through COMMAND_FAILED_EVENT and rejects, so callers can roll back.
 */
export function runCommand(conn: HALike | null | undefined, domain: string, service: string, entityId: string, data?: Record<string, unknown>): Promise<void> {
  if (!conn?.isConnected) {
    reportCommandFailure({ reason: 'offline', domain, service, entityId });
    return Promise.reject(new CommandError('offline', 'Not connected'));
  }
  let call: Promise<void>;
  try { call = Promise.resolve(conn.callService(domain, service, entityId, data)); } catch (err) { call = Promise.reject(err); }
  return call.catch((err: unknown) => {
    console.warn('[Command]', domain, service, entityId, err);
    reportCommandFailure({ reason: 'failed', domain, service, entityId });
    throw err instanceof Error ? err : new CommandError('failed', String(err));
  });
}

/** Fire and forget variant for marker quick actions: never rejects, resolves false on failure. */
export function sendActiveCommand(domain: string, service: string, entityId: string, data?: Record<string, unknown>): Promise<boolean> {
  return runCommand(activeConnection, domain, service, entityId, data).then(() => true, () => false);
}

export interface HAConnectOptions {
  url: string;
  port: number;
  token: string;
  /**
   * Whether to receive entity states after login. true: always subscribe to
   * state changes and fetch the full state list; false: never. Default
   * (undefined): subscribe only with an onStateChanged callback and fetch the
   * list only with an onInitialStates callback.
   */
  receiveStates?: boolean;
}

/** Build a WebSocket URL, using wss:// when the page is served over HTTPS. */
export function buildWsUrl(url: string, port: number): string {
  const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
  const host = url.trim().replace(/^(?:https?|wss?):\/\//i, '').split('/')[0].replace(/:\d+$/, '');
  return `${protocol}://${host}:${port}/api/websocket`;
}

/**
 * URL for the actual WebSocket. A LAN build served over HTTPS (needed for
 * WebGPU in Safari) cannot open ws:// to a plain-HTTP Home Assistant, so such
 * builds (VITE_HA_WS_PROXY=1: LAN preview, add-on) connect through the
 * server's same-origin proxy instead. An explicit https:// address still connects directly.
 */
export function haSocketUrl(url: string, port: number): string {
  const proxied = import.meta.env?.VITE_HA_WS_PROXY === '1' && window.location.protocol === 'https:' && !/^(?:https|wss):/i.test(url.trim());
  if (!proxied) return buildWsUrl(url, port);
  // Resolved against the page: the add-on build uses a relative base ('./').
  const socket = new URL('ha-ws', new URL(import.meta.env.BASE_URL, window.location.href));
  socket.protocol = 'wss:';
  socket.search = socket.hash = '';
  return socket.href;
}

export class HAConnection {
  private ws: WebSocket | null = null;
  private msgId = 1;
  /** Id of the pending get_states request; other array results are not entity states. */
  private statesRequestId: number | null = null;
  private callbacks: HACallbacks;
  private options: HAConnectOptions;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  /**
   * HA rejected the token. Retrying with the same token only adds failed logins,
   * and HA bans the device's IP after a few of them (http: login_attempts_threshold).
   * A new token creates a new connection, so this instance stays stopped.
   */
  private authRejected = false;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private pongTimer: ReturnType<typeof setTimeout> | null = null;
  /**
   * HA answered auth_ok on the current socket. An open socket is not usable
   * before that: HA reads the first message as the login.
   */
  private authenticated = false;
  /** Our auth message went out on the current socket. */
  private authSent = false;
  /** Reconnects when the handshake (open to auth_ok) stalls. */
  private handshakeTimer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;
  private pendingResults = new Map<number, {
    resolve: (value?: unknown) => void;
    reject: (err: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  }>();
  /** Active event subscriptions; `id` is the message id on the current socket. */
  private subscriptions = new Set<Subscription>();

  constructor(options: HAConnectOptions, callbacks: HACallbacks) {
    this.options = options;
    this.callbacks = callbacks;
  }

  connect(): void {
    if (this.disposed) return;
    this.authenticated = false;
    this.authSent = false;
    this.callbacks.onStatusChanged?.('connecting');

    const { url, port } = this.options;
    const wsUrl = haSocketUrl(url, port);
    try {
      this.ws = new WebSocket(wsUrl);
    } catch (err) {
      this.ws = null;
      this.callbacks.onStatusChanged?.('error');
      this.failPendingResults(err instanceof Error ? err : new Error('Invalid WebSocket URL'));
      console.warn('[HAConnection] Invalid WebSocket URL:', wsUrl, err);
      return;
    }
    const socket = this.ws;
    this.clearHandshakeTimer();
    this.handshakeTimer = setTimeout(() => {
      this.handshakeTimer = null;
      if (!this.authenticated) this.forceReconnect();
    }, 15000);

    this.ws.onopen = () => {
      // Wait for auth_required from HA
    };

    this.ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);

      if (msg.type === 'auth_required') {
        this.send({ type: 'auth', access_token: this.options.token });
        this.authSent = true;
        return;
      }

      if (msg.type === 'auth_ok') {
        this.authenticated = true;
        this.clearHandshakeTimer();
        this.callbacks.onStatusChanged?.('connected');
        const { receiveStates } = this.options;
        // Subscribe to state changes
        if (receiveStates ?? !!this.callbacks.onStateChanged) {
          this.send({ id: this.msgId++, type: 'subscribe_events', event_type: 'state_changed' });
        }
        // Fetch initial states
        if (receiveStates ?? !!this.callbacks.onInitialStates) {
          this.statesRequestId = this.msgId;
          this.send({ id: this.msgId++, type: 'get_states' });
        }
        // Start pinging so a silently-dropped (zombie) socket is detected
        this.startHeartbeat();
        // A new socket knows nothing of the old one's subscriptions
        for (const sub of this.subscriptions) this.sendSubscription(sub);
        return;
      }

      if (msg.type === 'auth_invalid') {
        this.clearHandshakeTimer();
        if (!this.authSent) {
          // HA read some other message as the login: a protocol slip, not a
          // rejected token. Drop this socket; onclose reconnects.
          this.callbacks.onStatusChanged?.('error');
          try { socket.close(); } catch { /* already closing */ }
          return;
        }
        this.authRejected = true;
        this.callbacks.onStatusChanged?.('auth_error');
        return;
      }

      if (msg.type === 'pong') {
        // Socket is alive — cancel the pending zombie-reconnect
        if (this.pongTimer) { clearTimeout(this.pongTimer); this.pongTimer = null; }
        return;
      }

      if (msg.type === 'event' && msg.id != null) {
        for (const sub of this.subscriptions) {
          if (sub.id === msg.id) { sub.onEvent(msg.event); return; }
        }
      }

      if (msg.type === 'event' && msg.event?.event_type === 'state_changed') {
        const { entity_id, new_state } = msg.event.data;
        // HA emits null when an entity is removed. Consumers expect a state object.
        this.callbacks.onStateChanged?.(entity_id, new_state ?? { entity_id, state: 'unavailable', attributes: {} });
        return;
      }

      if (msg.type === 'result') {
        const pending = this.pendingResults.get(msg.id);
        if (pending) {
          this.pendingResults.delete(msg.id);
          clearTimeout(pending.timer);
          msg.success ? pending.resolve(msg.result) : pending.reject(new Error(msg.error?.message ?? 'Service call failed'));
        } else if (this.settleSubscription(msg.id, msg.success)) {
          return;
        } else if (msg.id === this.statesRequestId && Array.isArray(msg.result)) {
          this.statesRequestId = null;
          this.callbacks.onInitialStates?.(msg.result);
        }
        return;
      }
    };

    this.ws.onerror = () => {
      this.callbacks.onStatusChanged?.('error');
    };

    this.ws.onclose = () => {
      this.authenticated = false;
      this.clearHandshakeTimer();
      this.stopHeartbeat();
      this.failPendingResults(new Error('Connection closed'));
      if (this.disposed) return;
      if (this.authRejected) { this.callbacks.onStatusChanged?.('auth_error'); return; }
      this.callbacks.onStatusChanged?.('disconnected');
      this.reconnectTimer = setTimeout(() => this.connect(), 5000);
    };
  }

  /**
   * Tear down the current socket (without waiting for `onclose`) and reconnect
   * immediately. Use after the app returns from the background, where the OS may
   * have killed the TCP connection while leaving the WebSocket reporting OPEN.
   */
  forceReconnect(): void {
    if (this.disposed || this.authRejected) return;
    this.authenticated = false;
    this.clearHandshakeTimer();
    this.stopHeartbeat();
    if (this.reconnectTimer) { clearTimeout(this.reconnectTimer); this.reconnectTimer = null; }
    if (this.ws) {
      // Detach handlers so the stale socket's onclose can't arm another reconnect
      this.ws.onopen = this.ws.onmessage = this.ws.onerror = this.ws.onclose = null;
      try { this.ws.close(); } catch { /* already closing */ }
      this.ws = null;
    }
    // Fail any in-flight requests so callers don't hang on the dead socket
    this.failPendingResults(new Error('Reconnecting'));
    this.connect();
  }

  /**
   * Check a possibly stale socket (e.g. after the app returns from the
   * background) without dropping a healthy one: an authenticated socket gets a
   * ping and is only replaced when no pong arrives within `timeoutMs`. A closed
   * socket reconnects at once; a handshake in progress is left to its watchdog.
   */
  verify(timeoutMs = 2500): void {
    if (this.disposed || this.authRejected) return;
    if (!this.isConnected) {
      if (this.ws && this.handshakeTimer && this.ws.readyState !== WebSocket.CLOSING && this.ws.readyState !== WebSocket.CLOSED) return;
      this.forceReconnect();
      return;
    }
    this.send({ id: this.msgId++, type: 'ping' });
    if (this.pongTimer) clearTimeout(this.pongTimer);
    this.pongTimer = setTimeout(() => this.forceReconnect(), timeoutMs);
  }

  private clearHandshakeTimer(): void {
    if (this.handshakeTimer) { clearTimeout(this.handshakeTimer); this.handshakeTimer = null; }
  }

  /** Periodically ping HA; if no pong returns in time, the socket is dead → reconnect. */
  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.heartbeatTimer = setInterval(() => {
      if (this.ws?.readyState !== WebSocket.OPEN) return;
      this.send({ id: this.msgId++, type: 'ping' });
      if (this.pongTimer) clearTimeout(this.pongTimer);
      this.pongTimer = setTimeout(() => this.forceReconnect(), 5000);
    }, 20000);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer) { clearInterval(this.heartbeatTimer); this.heartbeatTimer = null; }
    if (this.pongTimer) { clearTimeout(this.pongTimer); this.pongTimer = null; }
  }

  callService(domain: string, service: string, entityId: string, data?: Record<string, unknown>): Promise<void> {
    return this.request({
      type: 'call_service',
      domain,
      service,
      target: { entity_id: entityId },
      ...(data ? { service_data: data } : {}),
    }) as Promise<void>;
  }

  /** Send an arbitrary WS message and return the result. */
  request(msg: Record<string, unknown>): Promise<unknown> {
    // Before auth_ok HA would read the request as a (malformed) login.
    if (!this.isConnected) {
      return Promise.reject(new Error('Connection is not open'));
    }

    const id = this.msgId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.pendingResults.delete(id)) reject(new Error('Timeout'));
      }, 15000);
      this.pendingResults.set(id, { resolve, reject, timer });
      this.send({ ...msg, id });
    });
  }

  subscribe(msg: Record<string, unknown>, onEvent: (event: unknown) => void): () => void {
    const sub: Subscription = { msg, onEvent, id: null, failures: 0 };
    this.subscriptions.add(sub);
    // Before auth_ok the auth_ok branch sends it, exactly once.
    if (this.isConnected) this.sendSubscription(sub);
    return () => {
      clearTimeout(sub.retry);
      if (!this.subscriptions.delete(sub)) return;
      if (sub.id != null && this.isConnected) {
        this.request({ type: 'unsubscribe_events', subscription: sub.id }).catch(() => { /* socket gone: nothing to end */ });
      }
    };
  }

  /**
   * Answer to a subscription. Right after a restart Home Assistant refuses the ones
   * whose integration is not loaded yet; they are sent again with growing pauses.
   */
  private settleSubscription(id: number, success: boolean): boolean {
    const sub = [...this.subscriptions].find(s => s.id === id);
    if (!sub) return false;
    if (success) { sub.failures = 0; return true; }
    const wait = Math.min(300_000, 5000 * 2 ** sub.failures++);
    sub.retry = setTimeout(() => {
      // After a reconnect the subscription was sent again under a new id.
      if (this.subscriptions.has(sub) && sub.id === id && this.isConnected) this.sendSubscription(sub);
    }, wait);
    return true;
  }

  private sendSubscription(sub: Subscription): void {
    clearTimeout(sub.retry);
    sub.id = this.msgId++;
    this.send({ ...sub.msg, id: sub.id });
  }

  private send(msg: unknown): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  get isConnected(): boolean {
    return this.authenticated && this.ws?.readyState === WebSocket.OPEN;
  }

  dispose(): void {
    this.disposed = true;
    this.authenticated = false;
    this.clearHandshakeTimer();
    this.stopHeartbeat();
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.subscriptions.clear();
    this.failPendingResults(new Error('Connection disposed'));
    this.ws?.close();
    this.ws = null;
  }

  private failPendingResults(error: Error): void {
    for (const pending of this.pendingResults.values()) {
      clearTimeout(pending.timer);
      pending.reject(error);
    }
    this.pendingResults.clear();
  }
}
