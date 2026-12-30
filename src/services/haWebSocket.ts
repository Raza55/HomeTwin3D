import type { HAState } from '../types';
import { CompressedStates, type CompressedEvent } from './haCompressedStates.ts';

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
/**
 * offline: no connection, or it was lost before the answer. timeout: no answer in time.
 * rejected: Home Assistant refused; the message is its own. failed: anything else.
 */
export type CommandFailureReason = 'offline' | 'timeout' | 'rejected' | 'failed';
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
   * state changes (the subscription starts with the full list); false: never.
   * Default (undefined): subscribe only with an onStateChanged callback; with
   * only an onInitialStates callback the list is fetched once.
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

/**
 * The login Home Assistant rejected last, kept across reloads: boards reload by
 * themselves, and HA bans an address after a few failed logins (http:
 * login_attempts_threshold). Behind the add-on that is one address for all devices.
 */
const REJECTED_LOGIN_KEY = 'hometwin:rejectedLogin';
/**
 * The user may have been locked for a short time only, so the first pause is an hour. It
 * doubles with every further rejection: an unattended board must not add a failed login
 * per hour. A login that works resets the count, here and in HA.
 */
const REJECTED_PAUSE_MS = 60 * 60_000;
const REJECTED_PAUSE_MAX_MS = 8 * REJECTED_PAUSE_MS;
interface RejectedLogin { login: string; at: number; count: number }

/** 32 bits (FNV-1a) recognise address and token but cannot lead back to them. */
function loginHash(socketUrl: string, token: string): string {
  let hash = 0x811c9dc5;
  for (const char of `${socketUrl} ${token}`) hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193);
  return (hash >>> 0).toString(36);
}

function rejectedLogin(login: string): RejectedLogin | null {
  try {
    const entry = JSON.parse(localStorage.getItem(REJECTED_LOGIN_KEY) ?? 'null') as RejectedLogin | null;
    return entry?.login === login && Number.isFinite(entry.at) && entry.count >= 1 ? entry : null;
  } catch { return null; }
}

const rejectedPause = (count: number) => Math.min(REJECTED_PAUSE_MAX_MS, REJECTED_PAUSE_MS * 2 ** (count - 1));

/** Milliseconds until this login may be tried again, 0 when nothing speaks against it. */
function remainingPause(login: string): number {
  const entry = rejectedLogin(login);
  if (!entry) return 0;
  const passed = Date.now() - entry.at;
  // Negative: the clock was set back. Better one more try than an endless pause.
  return passed < 0 ? 0 : Math.max(0, rejectedPause(entry.count) - passed);
}

/** Returns the pause before the next try. */
function rememberRejectedLogin(login: string): number {
  const before = rejectedLogin(login);
  // Several open pages send the same login at the same moment: that is one rejection, not a longer pause.
  const count = before ? before.count + (remainingPause(login) > 0 ? 0 : 1) : 1;
  try { localStorage.setItem(REJECTED_LOGIN_KEY, JSON.stringify({ login, at: Date.now(), count } satisfies RejectedLogin)); } catch { /* only this page remembers it */ }
  return rejectedPause(count);
}

/** For requests that carry the same token past this connection (picture bridge): they would only add failed logins. */
export function isLoginPaused({ url, port, token }: HAConnectOptions): boolean {
  return remainingPause(loginHash(haSocketUrl(url, port), token)) > 0;
}

/** Call after a login that worked, or when the user saves the connection: the next connect() tries at once. */
export function forgetRejectedLogin(): void {
  try { localStorage.removeItem(REJECTED_LOGIN_KEY); } catch { /* nothing was stored either */ }
}

export class HAConnection {
  private ws: WebSocket | null = null;
  private msgId = 1;
  /** Id of the pending get_states request; other array results are not entity states. */
  private statesRequestId: number | null = null;
  /** Compressed state subscription on the current socket (haCompressedStates.ts). */
  private stateStream: { id: number; states: CompressedStates } | null = null;
  private callbacks: HACallbacks;
  private options: HAConnectOptions;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  /**
   * HA rejected the token (see REJECTED_LOGIN_KEY): no login before this time.
   * A new token creates a new connection, which does not wait.
   */
  private pausedUntil = 0;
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

    const { url, port, token } = this.options;
    const wsUrl = haSocketUrl(url, port);
    const login = loginHash(wsUrl, token);
    const pause = remainingPause(login);
    if (pause > 0) { this.pauseLogin(pause); return; }
    this.callbacks.onStatusChanged?.('connecting');
    try {
      this.ws = new WebSocket(wsUrl);
    } catch (err) {
      this.ws = null;
      this.callbacks.onStatusChanged?.('error');
      this.failPendingResults(err instanceof Error ? err.message : 'Invalid WebSocket URL');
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
      this.noteAlive();

      if (msg.type === 'auth_required') {
        this.send({ type: 'auth', access_token: this.options.token });
        this.authSent = true;
        return;
      }

      if (msg.type === 'auth_ok') {
        this.authenticated = true;
        this.clearHandshakeTimer();
        forgetRejectedLogin();
        this.callbacks.onStatusChanged?.('connected');
        const { receiveStates } = this.options;
        this.stateStream = null;
        this.statesRequestId = null;
        if (receiveStates ?? !!this.callbacks.onStateChanged) {
          // The first message is the complete list, later ones carry only what changed.
          this.stateStream = { id: this.msgId, states: new CompressedStates() };
          this.send({ id: this.msgId++, type: 'subscribe_entities' });
        } else if (receiveStates ?? !!this.callbacks.onInitialStates) {
          this.requestStateList();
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
        this.pauseLogin(rememberRejectedLogin(login));
        return;
      }

      if (msg.type === 'pong') return; // counted by noteAlive above

      if (msg.type === 'event' && this.stateStream && msg.id === this.stateStream.id) {
        this.receiveStates(this.stateStream.states, msg.event);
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
          msg.success ? pending.resolve(msg.result) : pending.reject(new CommandError('rejected', msg.error?.message ?? 'Service call failed'));
        } else if (this.stateStream && msg.id === this.stateStream.id) {
          if (msg.success) return;
          // Not offered by this server: the complete events and one list instead.
          this.stateStream = null;
          this.send({ id: this.msgId++, type: 'subscribe_events', event_type: 'state_changed' });
          if (this.options.receiveStates ?? !!this.callbacks.onInitialStates) this.requestStateList();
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
      this.failPendingResults('Connection closed');
      if (this.disposed) return;
      if (this.loginPaused) { this.callbacks.onStatusChanged?.('auth_error'); return; }
      this.callbacks.onStatusChanged?.('disconnected');
      this.reconnectTimer = setTimeout(() => this.connect(), 5000);
    };
  }

  private get loginPaused(): boolean { return Date.now() < this.pausedUntil; }

  /** Reports the rejected token and tries it again by itself after the pause. */
  private pauseLogin(ms: number): void {
    this.pausedUntil = Date.now() + ms;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => { this.pausedUntil = 0; this.forceReconnect(); }, ms);
    // Last: a listener may dispose this connection.
    this.callbacks.onStatusChanged?.('auth_error');
  }

  /** The complete state list, once (without a state subscription, or where it is refused). */
  private requestStateList(): void {
    this.statesRequestId = this.msgId;
    this.send({ id: this.msgId++, type: 'get_states' });
  }

  private receiveStates(stream: CompressedStates, event: CompressedEvent): void {
    const { snapshot, states } = stream.apply(event);
    if (snapshot) { this.callbacks.onInitialStates?.(states); return; }
    for (const state of states) this.callbacks.onStateChanged?.(state.entity_id, state);
  }

  /**
   * Tear down the current socket (without waiting for `onclose`) and reconnect
   * immediately. Use after the app returns from the background, where the OS may
   * have killed the TCP connection while leaving the WebSocket reporting OPEN.
   */
  forceReconnect(): void {
    if (this.disposed || this.loginPaused) return;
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
    this.failPendingResults('Reconnecting');
    this.connect();
  }

  /**
   * Check a possibly stale socket (e.g. after the app returns from the
   * background) without dropping a healthy one: an authenticated socket gets a
   * ping and is only replaced when no pong arrives within `timeoutMs`. A closed
   * socket reconnects at once; a handshake in progress is left to its watchdog.
   */
  verify(timeoutMs = 2500): void {
    if (this.disposed || this.loginPaused) return;
    if (!this.isConnected) {
      if (this.ws && this.handshakeTimer && this.ws.readyState !== WebSocket.CLOSING && this.ws.readyState !== WebSocket.CLOSED) return;
      this.forceReconnect();
      return;
    }
    this.send({ id: this.msgId++, type: 'ping' });
    this.expectAnswer(timeoutMs);
  }

  /**
   * Replaces the socket when nothing arrives within `ms`. A timer that fires late means
   * the page itself was busy (first frames after waking up, shader compilation) and has
   * not read its messages yet: it gets one more short wait instead of losing a healthy
   * connection.
   */
  private expectAnswer(ms: number, extended = false): void {
    if (this.pongTimer) clearTimeout(this.pongTimer);
    const due = performance.now() + ms;
    this.pongTimer = setTimeout(() => {
      this.pongTimer = null;
      if (!extended && performance.now() - due > 500) this.expectAnswer(2000, true);
      else this.forceReconnect();
    }, ms);
  }

  /** Any message proves that the socket is alive, not only the pong. */
  private noteAlive(): void {
    if (this.pongTimer) { clearTimeout(this.pongTimer); this.pongTimer = null; }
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
      this.expectAnswer(5000);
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
      return Promise.reject(new CommandError('offline', 'Connection is not open'));
    }

    const id = this.msgId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.pendingResults.delete(id)) reject(new CommandError('timeout', 'Timeout'));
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
    this.failPendingResults('Connection disposed');
    this.ws?.close();
    this.ws = null;
  }

  private failPendingResults(message: string): void {
    const error = new CommandError('offline', message);
    for (const pending of this.pendingResults.values()) {
      clearTimeout(pending.timer);
      pending.reject(error);
    }
    this.pendingResults.clear();
  }
}
