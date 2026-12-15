import { useCallback, useEffect, useReducer, useRef, useState } from 'react';

export interface CommittedSliderOptions {
  /** Minimum gap between two sends while dragging (leading send, then one trailing send). */
  throttleMs?: number;
  /** After the last send, remote values are ignored this long so the HA echo cannot move the thumb back. */
  echoHoldMs?: number;
}

export interface SliderClock {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

const systemClock: SliderClock = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/**
 * Timing logic of a slider that controls a remote value (pure, testable with a fake clock):
 * keeps a local draft while editing, sends at most once per throttle window plus a final
 * value on commit, holds the draft until the echo window has passed and reports failures.
 */
export class CommittedSliderCore<T> {
  private draft: { value: T } | null = null;
  private editing = false;
  private lastSendAt = Number.NEGATIVE_INFINITY;
  private lastSent: { value: T } | null = null;
  private holdUntil = Number.NEGATIVE_INFINITY;
  private trailing: unknown = null;
  private holdTimer: unknown = null;
  private inFlight = 0;
  private generation = 0;
  error: unknown = null;
  private send: (value: T) => Promise<void>;
  private readonly onUpdate: () => void;
  private readonly options: Required<CommittedSliderOptions>;
  private readonly clock: SliderClock;

  constructor(send: (value: T) => Promise<void>, onUpdate: () => void, options: Required<CommittedSliderOptions>, clock: SliderClock = systemClock) {
    this.send = send;
    this.onUpdate = onUpdate;
    this.options = options;
    this.clock = clock;
  }

  setSend(send: (value: T) => Promise<void>): void { this.send = send; }

  get busy(): boolean { return this.inFlight > 0; }

  /** Value to show: the draft while editing or holding for the echo, otherwise the remote value. */
  display(remote: T): T {
    if (this.draft && (this.editing || this.clock.now() < this.holdUntil)) return this.draft.value;
    return remote;
  }

  change(value: T): void {
    this.draft = { value };
    this.editing = true;
    const wait = this.lastSendAt + this.options.throttleMs - this.clock.now();
    if (wait <= 0) {
      this.clearTrailing();
      this.dispatch(value);
    } else if (this.trailing === null) {
      this.trailing = this.clock.setTimeout(() => {
        this.trailing = null;
        if (this.draft && this.editing && !(this.lastSent && Object.is(this.lastSent.value, this.draft.value))) this.dispatch(this.draft.value);
      }, wait);
    }
    this.onUpdate();
  }

  /** Pointer up, key up, blur or pointer cancel: send the final value once. */
  commit(value?: T): void {
    if (value !== undefined) this.draft = { value };
    if (!this.editing && value === undefined) return;
    this.editing = false;
    this.clearTrailing();
    if (this.draft && !(this.lastSent && Object.is(this.lastSent.value, this.draft.value))) this.dispatch(this.draft.value);
    else this.scheduleRelease();
    this.onUpdate();
  }

  /** Drop draft, timers and error, e.g. when the dialog switches to another device. */
  reset(): void {
    this.generation++;
    this.clearTrailing();
    if (this.holdTimer !== null) this.clock.clearTimeout(this.holdTimer);
    this.holdTimer = null;
    this.draft = null;
    this.editing = false;
    this.lastSent = null;
    this.lastSendAt = Number.NEGATIVE_INFINITY;
    this.holdUntil = Number.NEGATIVE_INFINITY;
    this.inFlight = 0;
    this.error = null;
  }

  dispose(): void { this.reset(); }

  private clearTrailing(): void {
    if (this.trailing !== null) this.clock.clearTimeout(this.trailing);
    this.trailing = null;
  }

  private dispatch(value: T): void {
    const generation = this.generation;
    this.lastSendAt = this.clock.now();
    this.lastSent = { value };
    this.holdUntil = this.lastSendAt + this.options.echoHoldMs;
    this.inFlight++;
    let call: Promise<void>;
    try { call = Promise.resolve(this.send(value)); } catch (err) { call = Promise.reject(err); }
    call.then(() => {
      if (generation !== this.generation) return;
      this.inFlight--;
      this.error = null;
      this.onUpdate();
    }, (err: unknown) => {
      if (generation !== this.generation) return;
      this.inFlight--;
      this.error = err ?? new Error('Command failed');
      // Show the real device value again once nobody is dragging.
      this.lastSent = null;
      if (!this.editing) { this.draft = null; this.holdUntil = Number.NEGATIVE_INFINITY; }
      this.onUpdate();
    });
    this.scheduleRelease();
  }

  private scheduleRelease(): void {
    if (this.holdTimer !== null) this.clock.clearTimeout(this.holdTimer);
    this.holdTimer = null;
    const wait = this.holdUntil - this.clock.now();
    if (wait <= 0) {
      if (!this.editing) this.draft = null;
      return;
    }
    this.holdTimer = this.clock.setTimeout(() => {
      this.holdTimer = null;
      if (this.editing) return;
      this.draft = null;
      this.onUpdate();
    }, wait);
  }
}

export interface CommittedSlider<T> {
  value: T;
  onChange: (value: T) => void;
  onCommit: (value?: T) => void;
  busy: boolean;
  error: unknown;
}

/**
 * Slider bound to a remote (HA) value. While the user drags, the thumb follows the
 * local draft and HA receives a throttled stream plus one final call; afterwards the
 * remote value takes over again. resetKey (e.g. the entity id) drops a stale draft.
 */
export function useCommittedSlider<T>(
  remote: T,
  send: (value: T) => Promise<void>,
  { throttleMs = 200, echoHoldMs = 1000 }: CommittedSliderOptions = {},
  resetKey?: unknown,
): CommittedSlider<T> {
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const [core] = useState(() => new CommittedSliderCore<T>(send, rerender, { throttleMs, echoHoldMs }));
  core.setSend(send);
  const firstKey = useRef(true);
  useEffect(() => {
    if (firstKey.current) { firstKey.current = false; return; }
    core.reset();
    rerender();
  }, [core, resetKey]);
  useEffect(() => () => core.dispose(), [core]);
  const onChange = useCallback((value: T) => core.change(value), [core]);
  const onCommit = useCallback((value?: T) => core.commit(value), [core]);
  return { value: core.display(remote), onChange, onCommit, busy: core.busy, error: core.error };
}
