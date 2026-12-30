import type { HAState, HAStateAttributes } from '../types';

/**
 * Reads Home Assistant's `subscribe_entities` stream. The first message carries every
 * entity, later ones only what changed (a new value, added or removed attributes). That
 * is about a seventh of the data of `state_changed`, which repeats the complete old and
 * new state with all attributes for every reading of a power meter.
 */
interface CompressedState { s: string; a?: HAStateAttributes; lc?: number; lu?: number }
interface CompressedDiff { '+'?: Partial<CompressedState>; '-'?: { a?: string[] } }
export interface CompressedEvent {
  /** Added entities, on the first message all of them. */
  a?: Record<string, CompressedState>;
  /** Changed entities. */
  c?: Record<string, CompressedDiff>;
  /** Removed entities. */
  r?: string[];
}

export interface StateUpdate {
  /** The first message of a subscription: the complete list. */
  snapshot: boolean;
  states: HAState[];
}

const iso = (seconds: number | undefined): string | undefined =>
  typeof seconds === 'number' && Number.isFinite(seconds) ? new Date(seconds * 1000).toISOString() : undefined;

export class CompressedStates {
  private readonly states = new Map<string, HAState>();
  private started = false;

  /** Applies one message. Every changed entity gets a new object; untouched ones keep theirs. */
  apply(event: CompressedEvent | null | undefined): StateUpdate {
    const snapshot = !this.started;
    this.started = true;
    const changed: HAState[] = [];
    for (const [entity_id, raw] of Object.entries(event?.a ?? {})) {
      const state: HAState = { entity_id, state: raw.s, attributes: raw.a ?? {}, last_changed: iso(raw.lc) };
      this.states.set(entity_id, state);
      changed.push(state);
    }
    for (const entity_id of event?.r ?? []) {
      if (this.states.delete(entity_id)) changed.push({ entity_id, state: 'unavailable', attributes: {} });
    }
    for (const [entity_id, diff] of Object.entries(event?.c ?? {})) {
      const before = this.states.get(entity_id);
      if (!before) continue;
      const add = diff['+'], removed = diff['-']?.a;
      let attributes = before.attributes;
      if (add?.a || removed?.length) {
        attributes = { ...attributes, ...add?.a };
        for (const key of removed ?? []) delete attributes[key];
      }
      const state: HAState = {
        entity_id,
        state: add?.s ?? before.state,
        attributes,
        // `lc` is only sent when the state itself changed; an attribute update sends `lu`.
        last_changed: iso(add?.lc) ?? before.last_changed,
      };
      this.states.set(entity_id, state);
      changed.push(state);
    }
    return { snapshot, states: changed };
  }
}
